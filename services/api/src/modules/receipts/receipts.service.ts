import {
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { LocaleEnum, ReceiptParseStatusEnum, ReceiptUploadErrorCodeEnum, VatClassEnum } from '@smetka/shared-types';
import type {
  IReceipt,
  IReceiptLineSuggestion,
  IReceiptLineWithProduct,
  IReceiptPage,
  IReceiptPageChain,
  IReceiptWithLines,
  IReceiptWorthToday,
  IReceiptChainToday,
  IReceiptLineCheaper,
  ICostOverTime,
  IInflationByChain,
  ISavedReceipt,
  ISpendingBreakdown,
  ISpendingItems,
  ISpendingSummary,
} from '@smetka/shared-types';
import type { TCostOverTimeQuery, TListReceiptsQuery, TMatchReceiptLineInput, TSpendingBreakdownQuery, TSpendingItemsQuery, TUploadReceipt } from '@smetka/validation';
import { ConfigService } from '@nestjs/config';
import { and, asc, desc, eq, inArray, isNotNull, isNull, gte, or, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { escapeLike } from '../../common/search/admin-search.helpers.js';
import { isUniqueViolation } from '../../common/utils/postgres-error.utils.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import {
  categories,
  categoryTranslations,
  chainTaxNumbers,
  chains,
  fiscalDevices,
  goldProducts,
  receiptLines,
  receipts,
  silverProducts,
  silverProductsGoldProduct,
  stores,
  userProductStats,
} from '../database/schema.js';
import {
  IParsedReceiptLine,
  RECEIPT_CHEAPER_MIN_DEN,
  RECEIPT_CHEAPER_MIN_SHARE,
  RECEIPT_CHEAPER_MIN_WEEKS,
  RECEIPT_CHEAPER_MOST,
  RECEIPT_CHEAPER_WEEKS,
  RECEIPT_TIME_ZONE,
  ReceiptParseError,
  closestTaxNumber,
  parseQrPayload,
  parseReceiptBody,
  printedReceiptNumber,
} from './receipt-parser.helpers.js';
import { ReceiptMatchStepEnum } from './receipt-match-step.types.js';
import { toReceipt, toReceiptLine, toReceiptSummary } from './receipt-mappers.helpers.js';
import { buildCostWeeks } from './receipt-cost.helpers.js';
import { buildChainInflation, INFLATION_MONTHS, INFLATION_WINDOW_DAYS } from './receipt-inflation.helpers.js';
import type { IInflationChainRow } from './receipt-inflation.helpers.js';
import { buildSpendingBreakdown, toSpendingItem } from './spending-breakdown.helpers.js';
import type { ISpendingCategoryRow, ISpendingChainRow, ISpendingItemRow } from './spending-breakdown.helpers.js';
import { abbrevLeftover, abbrevShortlistWord, abbrevTokens, withKnownBrand } from './receipt-abbrev-match.helpers.js';
import {
  cyrillicLookalikes,
  FOLD_FROM,
  FOLD_TO,
  fuzzyMatchKey,
  KEY_FROM,
  KEY_TO,
  receiptMatchKey,
} from './receipt-match-key.helpers.js';
import { zeroVariants } from './receipt-ocr-repair.helpers.js';
import { LATIN_NAME_FROM, LATIN_NAME_TO, latinNameKey, latinNameText, packUnitsOf } from './receipt-latin-match.helpers.js';
import { isContainedMatch, isNearMatch, nearMatchTokens, shortlistStem } from './receipt-near-match.helpers.js';
import { guessChainFromHeader } from './receipt-chain-ai.helpers.js';
import { chainByPrintedName, shopLines } from './receipt-chain-name.helpers.js';
import { matchStoreByAddress } from './receipt-store-match.helpers.js';
import {
  isReceiptPhotoReadEnabled,
  readReceiptPhoto,
  RECEIPT_PHOTOS_PER_SITE,
  RECEIPT_PHOTOS_PER_USER,
  RECEIPT_PHOTOS_WINDOW_MS,
  ReceiptPhotoReadError,
} from './receipt-photo-reader.helpers.js';
import { ReportRateLimiter } from '../site-reports/site-reports.helpers.js';
import { stitchReceiptPages } from './receipt-stitch.helpers.js';

// 18% / 5% / 10% / 0% — see docs/receipt-format.md. docs/receipt-format.md's
// footer "VAT breakdown" has no concrete parseable format documented (no
// real receipt sample to check it against yet), so vatTotal is always
// DERIVED from each line's own vatClass rather than OCR'd directly —
// receipts.total (ВКУПЕН ПРОМЕТ) is what actually gates parseStatus below.
const VAT_RATES: Record<VatClassEnum, number> = {
  [VatClassEnum.Standard]: 0.18,
  [VatClassEnum.Reduced5]: 0.05,
  [VatClassEnum.Reduced10]: 0.1,
  [VatClassEnum.Zero]: 0,
};

// lineTotal is VAT-inclusive — back out the tax portion at this line's rate
function deriveLineVat(lineTotal: number, vatClass: VatClassEnum): number {
  const rate = VAT_RATES[vatClass];
  return lineTotal - lineTotal / (1 + rate);
}

// KAM rounds the receipt total to the whole denar (lines 909,75 -> total
// 910,00; 220,16 -> 220,00), so allow half a denar; anything bigger is a
// genuine total_mismatch
const TOTAL_TOLERANCE = 0.5;

// how many months / products GET /receipts/spending returns
// cut-name match (matchByPrefixAndPrice): the shortest key worth trying, how
// many listings may start with it, and how far back a price still counts
// (the archive can lag the receipt by days)
const PREFIX_MIN_KEY = 10;
const PREFIX_MAX_CANDIDATES = 20;
const PRICE_LOOKBACK_DAYS = 14;
/** other chains shown under a receipt's "today" figures */
// receipt-longer-than-listing match (matchByContainedAndPrice): how many
// listings the SQL shortlist may return before the word check
const CONTAINED_MAX_CANDIDATES = 200;
// abbreviated-name match (matchByAbbreviationAndPrice): the SQL shortlist cap
// (a brand plus the size; dm's Babylove 100g line alone is ~15 listings)
const ABBREV_MAX_CANDIDATES = 300;
// a line's suggestions when no listing starts with its name: listings sharing
// at least half its words (and 2), most shared first
const SIMILAR_MAX_SUGGESTIONS = 8;
// a search on an unmatched line: at most this many products
const SEARCH_MAX_SUGGESTIONS = 20;
// OCR fuzzy match (matchByFuzzyAndPrice): listings whose words look like the
// line's (trigram similarity), the best one priced at the receipt's price
// and clearly ahead of the next such listing
// a line's quantity in whole packs: 2 sachets of a box of 30 are 2/30 of it
const PACKS_BOUGHT = sql.raw('(rl.qty::float8 / coalesce(rl.pack_units, 1))');
const PREFIX_ENOUGH_SUGGESTIONS = 4;
const BRAND_MIN_LISTINGS = 5;
const FUZZY_MIN_SIMILARITY = 0.25;
const FUZZY_CANDIDATES = 15;
const FUZZY_MIN_LEAD = 0.1;
// ...at any price the listing had from PRICE_LOOKBACK_DAYS before to this
// many days after the printed date: the OCR misreads dates too (28 as 26)
const FUZZY_DAYS_AFTER = 4;
const SPENDING_MONTHS = 12;
const SPENDING_TOP_PRODUCTS = 10;
const SPENDING_ITEMS_MAX = 300;

// a parsed line with the product found for it, the step that found it and the chain's price
type TResolvedLine = IParsedReceiptLine & { goldProductId?: string; listedPrice?: number; matchedBy?: ReceiptMatchStepEnum };

// what the stats need of the database: itself or a transaction
type TStatsDb = Pick<TDrizzleDB, 'select' | 'insert' | 'update' | 'delete'>;

@Injectable()
export class ReceiptsService {
  private readonly logger = new Logger(ReceiptsService.name);
  private readonly photoLimiter = new ReportRateLimiter(RECEIPT_PHOTOS_PER_USER, RECEIPT_PHOTOS_PER_SITE, RECEIPT_PHOTOS_WINDOW_MS);

  constructor(
    @Inject('DRIZZLE_DB') private readonly db: TDrizzleDB,
    // RECEIPTS_ALLOW_RESCAN=true (local testing only): scanning a receipt
    // already stored, by anyone, replaces it with the new parse instead of
    // returning it or refusing it
    @Optional() private readonly config?: ConfigService,
  ) {}

  private get allowRescan(): boolean {
    return this.config?.get<string>('RECEIPTS_ALLOW_RESCAN') === 'true';
  }

  /**
   * The printed lines parsed: from the photos when they came and photo
   * reading is on (receipt-photo-reader.helpers.ts), else the device's OCR
   * lines; several photos of one receipt are joined first
   * (receipt-stitch.helpers.ts). With both, the photos' parse wins unless
   * only the OCR one adds up. `lines` are the ones for the receipt number.
   */
  private async parseUpload(userId: string, input: TUploadReceipt): Promise<{ body: ReturnType<typeof parseReceiptBody>; lines: string[] }> {
    const addsUp = (b: ReturnType<typeof parseReceiptBody>) =>
      b.total !== undefined && b.lines.length > 0 && Math.abs(sum(b.lines.map((l) => l.lineTotal)) - b.total) <= TOTAL_TOLERANCE;
    const ocrPages = input.ocrPages ?? [input.ocrLines];
    const fromOcr = ocrPages.some((page) => page.length > 0) ? stitchReceiptPages(ocrPages, addsUp) : undefined;
    const photos = input.photosJpegBase64 ?? (input.photoJpegBase64 ? [input.photoJpegBase64] : []);
    if (photos.length === 0) return fromOcr ?? stitchReceiptPages([[]], addsUp);
    if (!isReceiptPhotoReadEnabled()) {
      if (fromOcr) return fromOcr;
      // not a 422: nothing is wrong with the code or the photo
      throw new ServiceUnavailableException('Reading receipt photos is turned off');
    }
    if (!this.photoLimiter.allow(userId, Date.now(), photos.length)) {
      this.logger.warn(`receipt photos: daily limit reached (${photos.length} asked)`);
      if (fromOcr) return fromOcr;
      throw new HttpException(
        { message: 'No more receipt photos can be read today', code: ReceiptUploadErrorCodeEnum.PhotoReadsSpent },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    let photoPages;
    try {
      photoPages = await Promise.all(photos.map((photo) => readReceiptPhoto(photo)));
    } catch (error) {
      if (!(error instanceof ReceiptPhotoReadError)) throw error;
      if (fromOcr) return fromOcr;
      throw new ServiceUnavailableException('The photo could not be read right now. Try again in a minute.');
    }
    const fromPhotos = stitchReceiptPages(photoPages, addsUp);
    const isOcrBetter = fromOcr && !addsUp(fromPhotos.body) && addsUp(fromOcr.body);
    return { body: isOcrBetter ? fromOcr.body : fromPhotos.body, lines: fromPhotos.lines };
  }

  async upload(userId: string, input: TUploadReceipt): Promise<IReceipt> {
    let qr;
    try {
      qr = parseQrPayload(Buffer.from(input.qrPayloadBase64, 'base64'));
    } catch (error) {
      if (error instanceof ReceiptParseError) {
        throw new UnprocessableEntityException(error.message);
      }
      throw error;
    }

    // a phone's camera loses the code's receipt number: it is also printed,
    // so the receipt is read before the dedup check
    let parsed;
    let receiptNumber = qr.receiptNumber;
    if (receiptNumber === undefined) {
      parsed = await this.parseUpload(userId, input);
      receiptNumber = printedReceiptNumber(parsed.lines, qr.counterTail);
      if (receiptNumber === undefined) {
        throw new UnprocessableEntityException({
          message: 'The receipt number beside the date could not be read from the photo',
          code: ReceiptUploadErrorCodeEnum.NumberUnreadable,
        });
      }
    }

    // idempotent re-upload: same physical receipt scanned twice just
    // returns what's already stored, rather than erroring or duplicating —
    // (deviceSerial, receiptNumber) is the schema's own dedup key
    // (one saved row, and one draft beside it while it's scanned again)
    const existing = await this.db
      .select()
      .from(receipts)
      .where(
        and(
          eq(receipts.deviceSerial, qr.deviceSerial),
          eq(receipts.receiptNumber, receiptNumber),
        ),
      );
    // a receipt is one physical piece of paper — if another account already
    // uploaded it, don't hand this user someone else's row (the dedup key
    // is global, not per-user)
    const rescan = this.allowRescan;
    if (existing.some((r) => r.userId !== userId) && !rescan) {
      throw new ConflictException('This receipt was already added by another account');
    }
    // a saved ok receipt is returned as it is
    const savedBefore = existing.find((r) => r.saved !== false);
    if (savedBefore?.parseStatus === ReceiptParseStatusEnum.Ok && !rescan) {
      return toReceipt(savedBefore);
    }
    const draft = input.draft === true;
    // saved but not ok (total_mismatch / manual): this upload is the retake
    // the app asks for. A draft replaces only an earlier draft; the saved
    // receipt stays until save() swaps them, so leaving the scan loses nothing

    const { body } = parsed ?? (await this.parseUpload(userId, input));

    // the store and chain: from the fiscal device in the QR when we know it,
    // else the chain from the printed tax number (or the printed shop name)
    // and the store from the header address. Without a chain every line stays unmatched; the
    // receipt and lines are still stored.
    const device = await this.resolveStore(
      qr.deviceSerial,
      body.taxNumbers,
      body.headerLines,
      body.lines.map((line) => line.rawString),
      // the shopper allowed Gemini to read this receipt
      isReceiptPhotoReadEnabled() && Boolean(input.photoJpegBase64 || input.photosJpegBase64?.length),
    );

    // a draft stores its lines unmatched: the client resolves them one by
    // one (resolveLine) to show progress, then saves
    const resolvedLines: TResolvedLine[] = draft
      ? body.lines.map((line) => ({ ...line }))
      : await this.resolveLines(body.lines, device?.chainId, userId, {
          storeId: device?.storeId ?? undefined,
          purchasedAt: body.purchasedAt ?? new Date(),
        });

    const total = body.total ?? sum(resolvedLines.map((l) => l.lineTotal));
    const vatTotal = sum(resolvedLines.map((l) => deriveLineVat(l.lineTotal, l.vatClass)));
    const linesTotal = sum(resolvedLines.map((l) => l.lineTotal));

    let parseStatus: ReceiptParseStatusEnum;
    if (resolvedLines.length === 0 || body.total === undefined) {
      // nothing usable came through OCR, or the footer total itself wasn't
      // recognized — never silently trust a receipt we can't validate
      parseStatus = ReceiptParseStatusEnum.Manual;
    } else if (Math.abs(linesTotal - body.total) > TOTAL_TOLERANCE) {
      parseStatus = ReceiptParseStatusEnum.TotalMismatch;
    } else {
      parseStatus = ReceiptParseStatusEnum.Ok;
    }

    const receipt = await this.db.transaction(async (tx) => {
      for (const old of existing) {
        if (old.saved === false) await this.deleteDraft(tx, old.id);
        else if (!draft) await this.deleteRows(tx, old.id);
      }

      const [inserted] = await tx
        .insert(receipts)
        .values({
          userId,
          storeId: device?.storeId,
          chainId: device?.chainId,
          deviceSerial: qr.deviceSerial,
          receiptNumber,
          purchasedAt: body.purchasedAt ?? new Date(),
          total: total.toFixed(2),
          vatTotal: vatTotal.toFixed(2),
          parseStatus,
          saved: !draft,
        })
        .returning();

      if (resolvedLines.length > 0) {
        await tx.insert(receiptLines).values(
          resolvedLines.map((line) => ({
            receiptId: inserted.id,
            chainSku: line.chainSku,
            rawString: line.rawString,
            qty: line.qty.toFixed(3),
            unitPrice: line.unitPrice.toFixed(2),
            lineTotal: line.lineTotal.toFixed(2),
            listedPrice: line.listedPrice?.toFixed(2),
            packUnits: line.packUnits,
            vatClass: line.vatClass,
            goldProductId: line.goldProductId,
            matchedBy: line.matchedBy,
          })),
        );
      }

      return inserted;
    });

    // only an ok receipt counts toward userProductStats — a total_mismatch/
    // manual one is waiting for a retake (which replaces it, see above), so
    // counting it now would double-count once the retake lands.
    // Best-effort — a stats-recompute failure shouldn't fail the upload
    // itself, the receipt/lines are already durably stored either way.
    // a rescan (RECEIPTS_ALLOW_RESCAN) of a receipt that was ok was counted
    // by its first upload already
    const countedBefore = savedBefore?.parseStatus === ReceiptParseStatusEnum.Ok;
    if (!draft && parseStatus === ReceiptParseStatusEnum.Ok && !countedBefore) {
      await this.recomputeStats(
        this.db,
        userId,
        resolvedLines.filter(
          (l): l is typeof l & { goldProductId: string } => l.goldProductId != null,
        ),
        receipt.purchasedAt,
      ).catch(this.onStatsFailed);
    }

    return toReceipt(receipt);
  }

  /** The user's receipts, newest purchase first. Fetches one extra row to know whether another page exists. */
  async list(userId: string, query: TListReceiptsQuery): Promise<IReceiptPage> {
    const rows = await this.db
      .select(this.summaryColumns())
      .from(receipts)
      .leftJoin(stores, eq(stores.id, receipts.storeId))
      .leftJoin(chains, eq(chains.id, receipts.chainId))
      .where(
        and(
          eq(receipts.userId, userId),
          eq(receipts.saved, true),
          query.chainId ? eq(receipts.chainId, query.chainId) : undefined,
          query.month
            ? sql`to_char(${receipts.purchasedAt} at time zone ${sql.raw(`'${RECEIPT_TIME_ZONE}'`)}, 'YYYY-MM') = ${query.month}`
            : undefined,
          query.q ? this.receiptSearch(query.q) : undefined,
        ),
      )
      .orderBy(desc(receipts.purchasedAt), desc(receipts.createdAt))
      .limit(query.limit + 1)
      .offset(query.offset);

    const items = rows.slice(0, query.limit).map(toReceiptSummary);
    const worth = await this.worthToday(userId, items.map((i) => i.id));
    const cheaper = await this.usuallyCheaper(items.map((i) => i.id));
    for (const item of items) {
      const count = cheaper.counts.get(item.id);
      if (count) item.usuallyCheaperCount = count;
    }
    for (const item of items) {
      const w = worth.byReceipt.get(item.id);
      if (w) item.worthToday = w;
    }
    return {
      items,
      limit: query.limit,
      offset: query.offset,
      hasMore: rows.length > query.limit,
      // the store filter's choices: every chain the user has receipts from
      ...(query.offset === 0 ? { chains: await this.receiptChains(userId) } : {}),
    };
  }

  /** a product on the receipt (its name or the printed text), its store or its chain */
  private receiptSearch(q: string): SQL {
    const like = `%${escapeLike(q)}%`;
    return sql`(${stores.name} ilike ${like} or ${chains.name} ilike ${like} or exists (
      select 1 from ${receiptLines}
      left join ${goldProducts} on ${goldProducts.id} = ${receiptLines.goldProductId}
      where ${receiptLines.receiptId} = ${receipts.id}
        and (${receiptLines.rawString} ilike ${like} or ${goldProducts.canonicalName} ilike ${like} or ${goldProducts.canonicalNameEn} ilike ${like})
    ))`;
  }

  private async receiptChains(userId: string): Promise<IReceiptPageChain[]> {
    return this.db
      .selectDistinct({ id: chains.id, name: chains.name })
      .from(receipts)
      .innerJoin(chains, eq(chains.id, receipts.chainId))
      .where(and(eq(receipts.userId, userId), eq(receipts.saved, true)))
      .orderBy(chains.name);
  }

  /**
   * Removes one of the caller's receipts (a wrong scan) with its lines. Its
   * products' purchase stats are rebuilt from the user's remaining `ok`
   * receipts, keeping each row's `muted`. 404 for someone else's receipt.
   */
  async remove(userId: string, receiptId: string): Promise<void> {
    const [receipt] = await this.db
      .select({ id: receipts.id, parseStatus: receipts.parseStatus, saved: receipts.saved, createdAt: receipts.createdAt })
      .from(receipts)
      .where(and(eq(receipts.id, receiptId), eq(receipts.userId, userId)));
    if (!receipt) {
      throw new NotFoundException('Receipt not found');
    }
    const touched = await this.db
      .selectDistinct({ goldProductId: receiptLines.goldProductId })
      .from(receiptLines)
      .where(and(eq(receiptLines.receiptId, receiptId), isNotNull(receiptLines.goldProductId)));
    const goldIds = touched.map((t) => t.goldProductId).filter((id): id is string => id != null);

    // a draft or an unchecked receipt never reached the stats: rebuilding
    // would only drop products the user follows by hand
    const isCounted = receipt.saved && receipt.parseStatus === ReceiptParseStatusEnum.Ok;
    await this.db.transaction(async (tx) => {
      await this.deleteRows(tx, receiptId);
      if (isCounted && goldIds.length > 0) await this.rebuildStats(tx, userId, goldIds, receipt.createdAt);
    });
  }

  /**
   * Throws away a scan the user left. Never a saved receipt: the row lock
   * makes it wait for a save() in progress, and then there's no draft.
   * Nothing to discard is fine, so the apps can call it blindly.
   */
  async discardDraft(userId: string, receiptId: string): Promise<void> {
    await this.db.transaction((tx) => this.deleteDraft(tx, receiptId, userId));
  }

  private async deleteDraft(db: TStatsDb, receiptId: string, userId?: string): Promise<void> {
    const [draft] = await db
      .select({ id: receipts.id })
      .from(receipts)
      .where(
        and(eq(receipts.id, receiptId), eq(receipts.saved, false), userId ? eq(receipts.userId, userId) : undefined),
      )
      .for('update');
    if (draft) await this.deleteRows(db, draft.id);
  }

  private async deleteRows(db: TStatsDb, receiptId: string): Promise<void> {
    await db.delete(receiptLines).where(eq(receiptLines.receiptId, receiptId));
    await db.delete(receipts).where(eq(receipts.id, receiptId));
  }

  /** One receipt with its lines. 404 (not 403) for someone else's receipt, so ids can't be probed. */
  async get(userId: string, receiptId: string): Promise<IReceiptWithLines> {
    const [row] = await this.db
      .select(this.summaryColumns())
      .from(receipts)
      .leftJoin(stores, eq(stores.id, receipts.storeId))
      .leftJoin(chains, eq(chains.id, receipts.chainId))
      .where(and(eq(receipts.id, receiptId), eq(receipts.userId, userId)));
    if (!row) {
      throw new NotFoundException('Receipt not found');
    }

    const department = alias(categories, 'department');
    // receipt_lines has no position column, so this order isn't guaranteed
    // to match the printed order — see services/api/CLAUDE.md's Receipts
    // section
    const lines = await this.db
      .select({
        id: receiptLines.id,
        receiptId: receiptLines.receiptId,
        chainSku: receiptLines.chainSku,
        rawString: receiptLines.rawString,
        qty: receiptLines.qty,
        unitPrice: receiptLines.unitPrice,
        lineTotal: receiptLines.lineTotal,
        listedPrice: receiptLines.listedPrice,
        packUnits: receiptLines.packUnits,
        vatClass: receiptLines.vatClass,
        goldProductId: receiptLines.goldProductId,
        productName: goldProducts.canonicalName,
        productNameEn: goldProducts.canonicalNameEn,
        productImageUrl: goldProducts.imageUrl,
        categoryId: department.id,
        categoryName: department.name,
        categoryNameEn: department.nameEn,
        categoryNameSq: categoryTranslations.name,
      })
      .from(receiptLines)
      .leftJoin(goldProducts, eq(goldProducts.id, receiptLines.goldProductId))
      .leftJoin(categories, eq(categories.id, goldProducts.categoryId))
      // two levels: a product filed on a main category is its own department
      .leftJoin(department, eq(department.id, sql`coalesce(${categories.parentId}, ${categories.id})`))
      .leftJoin(
        categoryTranslations,
        and(eq(categoryTranslations.categoryId, department.id), eq(categoryTranslations.locale, LocaleEnum.Sq)),
      )
      .where(eq(receiptLines.receiptId, receiptId));

    const worth = (await this.worthToday(userId, [receiptId])).byReceipt.get(receiptId);
    const cheaper = await this.usuallyCheaper([receiptId]);
    const count = cheaper.counts.get(receiptId);
    return {
      ...toReceiptSummary(row),
      ...(worth ? { worthToday: worth } : {}),
      ...(count ? { usuallyCheaperCount: count } : {}),
      lines: lines.map((line) => {
        const mapped = toReceiptLine(line);
        const at = mapped.goldProductId ? cheaper.byProduct.get(mapped.goldProductId) : undefined;
        if (!at?.length) return mapped;
        // what one bought unit would have saved, as the line shows its price
        const units = mapped.packUnits ?? 1;
        return { ...mapped, cheaperAt: at.map((c) => ({ ...c, saving: Math.round((c.saving / units) * 100) / 100 })) };
      }),
    };
  }

  /**
   * The receipts' matched products that another chain has usually sold
   * cheaper than the receipt's chain: week by week over the last
   * RECEIPT_CHEAPER_WEEKS (each chain's median store price that week, from
   * the price_stores spans, as in costOverTime), cheaper by at least
   * RECEIPT_CHEAPER_MIN_SHARE and RECEIPT_CHEAPER_MIN_DEN in at least
   * RECEIPT_CHEAPER_MOST of the weeks both sold it (and at least
   * RECEIPT_CHEAPER_MIN_WEEKS of them). Per product every such chain
   * (biggest saving first), and how many such products each receipt has.
   */
  private async usuallyCheaper(
    receiptIds: string[],
  ): Promise<{ byProduct: Map<string, IReceiptLineCheaper[]>; counts: Map<string, number> }> {
    const byProduct = new Map<string, IReceiptLineCheaper[]>();
    const counts = new Map<string, number>();
    if (receiptIds.length === 0) return { byProduct, counts };
    const rows = (await this.db.execute(sql`
      with basket as (
        select distinct r.id as receipt_id, rl.gold_product_id as g, r.chain_id as c
        from receipts r
        join receipt_lines rl on rl.receipt_id = r.id and rl.gold_product_id is not null
        where r.id in (${sql.join(
          receiptIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        )}) and r.chain_id is not null
      ),
      weeks as (
        select generate_series(
          date_trunc('week', current_date - ${(RECEIPT_CHEAPER_WEEKS - 1) * 7}::int)::date,
          date_trunc('week', current_date)::date,
          interval '1 week'
        )::date as w
      ),
      weekly as (
        select sg.gold_product_id as g, rp.chain_id as c, wk.w,
               percentile_cont(0.5) within group (order by pp.price::float8) as price
        from (select distinct g from basket) bg
        join silver_products_gold_product sg on sg.gold_product_id = bg.g
        join raw_products rp on rp.silver_product_id = sg.silver_product_id and not rp.short_dated and not rp.reduced
        join prices pp on pp.raw_product_id = rp.id
        join price_stores ps on ps.price_id = pp.id
        join weeks wk on ps.first_seen <= wk.w + 6 and ps.last_seen >= wk.w
        group by 1, 2, 3
      ),
      pairs as (select distinct g, c from basket),
      compared as (
        select p.g, p.c, o.c as other, count(*)::int as of_weeks,
               count(*) filter (
                 where o.price <= m.price * (1 - ${RECEIPT_CHEAPER_MIN_SHARE}::float8)
                   and o.price <= m.price - ${RECEIPT_CHEAPER_MIN_DEN}::float8
               )::int as weeks,
               avg(m.price - o.price) filter (
                 where o.price <= m.price * (1 - ${RECEIPT_CHEAPER_MIN_SHARE}::float8)
                   and o.price <= m.price - ${RECEIPT_CHEAPER_MIN_DEN}::float8
               ) as saving
        from pairs p
        join weekly m on m.g = p.g and m.c = p.c
        join weekly o on o.g = p.g and o.w = m.w and o.c <> p.c
        group by 1, 2, 3
      ),
      best as (
        select g, c, other, weeks, of_weeks, saving
        from compared
        where of_weeks >= ${RECEIPT_CHEAPER_MIN_WEEKS}
          and weeks >= of_weeks * ${RECEIPT_CHEAPER_MOST}::float8
      )
      select b.receipt_id, b.g, best.other, ch.name, ch.logo_url, ch.logo_on_dark,
             best.weeks, best.of_weeks, best.saving::float8 as saving
      from basket b
      join best on best.g = b.g and best.c = b.c
      join chains ch on ch.id = best.other
      order by b.receipt_id, b.g, best.saving desc, ch.name
    `)) as unknown as {
      receipt_id: string;
      g: string;
      other: string;
      name: string;
      logo_url: string | null;
      logo_on_dark: boolean;
      weeks: number;
      of_weeks: number;
      saving: number;
    }[];
    const seen = new Set<string>();
    for (const r of rows) {
      if (!seen.has(`${r.receipt_id}:${r.g}`)) {
        seen.add(`${r.receipt_id}:${r.g}`);
        counts.set(r.receipt_id, (counts.get(r.receipt_id) ?? 0) + 1);
      }
      if (seen.has(`${r.g}:${r.other}`)) continue;
      seen.add(`${r.g}:${r.other}`);
      const list = byProduct.get(r.g) ?? [];
      byProduct.set(r.g, list);
      list.push({
        chainId: r.other,
        name: r.name,
        ...(r.logo_url ? { logoUrl: r.logo_url } : {}),
        ...(r.logo_on_dark ? { logoOnDark: true } : {}),
        weeks: Number(r.weeks),
        ofWeeks: Number(r.of_weeks),
        saving: Math.round(Number(r.saving) * 100) / 100,
      });
    }
    return { byProduct, counts };
  }

  /**
   * Listings an unmatched line could be: the register cut its name short and
   * several of the chain's listings start with it (flavours, colours,
   * sizes at one price). Closest price first, so the user's pick is usually
   * the top row.
   */
  async lineSuggestions(userId: string, receiptId: string, lineId: string, q?: string): Promise<IReceiptLineSuggestion[]> {
    const { receipt, line } = await this.ownedLine(userId, receiptId, lineId);
    if (!receipt.chainId) {
      return [];
    }
    const search = q?.trim();
    const at = { storeId: receipt.storeId ?? undefined, purchasedAt: receipt.purchasedAt };
    const candidatesFor = async (name: string) => {
      const byPrefix = await this.prefixCandidates(name, receipt.chainId!);
      if (byPrefix.length >= PREFIX_ENOUGH_SUGGESTIONS) return { list: byPrefix, prefixed: true };
      const similar = await this.similarCandidates(name, receipt.chainId!);
      // a Latin name printed in Cyrillic: its listing first, then others like it
      const latin = [
        ...(await this.prefixCandidates(name, receipt.chainId!, true)),
        ...(await this.similarCandidates(name, receipt.chainId!, true)),
      ];
      const seen = new Set<string>();
      // one listing starting with the name may still be the wrong one: it
      // leads, others like it follow
      const list = [...byPrefix, ...latin, ...similar].filter((c) => !seen.has(c.id) && seen.add(c.id));
      return { list: list.slice(0, SIMILAR_MAX_SUGGESTIONS), prefixed: false };
    };
    // a search: the store's catalogued products with every word in a name
    // (theirs, the catalog's or its English one), in the order found
    let found = search
      ? { list: await this.searchCandidates(search, receipt.chainId), prefixed: false }
      : await candidatesFor(line.rawString);
    // else the name as read, then read back as Cyrillic (cyrillicLookalikes)
    const lookalike = cyrillicLookalikes(line.rawString);
    if (!search && found.list.length === 0 && lookalike !== line.rawString) {
      found = await candidatesFor(lookalike);
    }
    const { list: candidates, prefixed: isPrefixed } = found;
    if (candidates.length === 0) {
      return [];
    }
    const ids = candidates.map((c) => c.id);
    const prices = await this.latestPrices(ids, at);
    const gold = await this.db
      .select({
        silverProductId: silverProductsGoldProduct.silverProductId,
        goldProductId: goldProducts.id,
        name: goldProducts.canonicalName,
        nameEn: goldProducts.canonicalNameEn,
        imageUrl: goldProducts.imageUrl,
      })
      .from(silverProductsGoldProduct)
      .innerJoin(goldProducts, eq(goldProducts.id, silverProductsGoldProduct.goldProductId))
      .where(inArray(silverProductsGoldProduct.silverProductId, ids));
    const goldBySilver = new Map(gold.map((g) => [g.silverProductId, g]));
    const unitPrice = Number(line.unitPrice);
    return candidates
      .map((c) => {
        const seen = prices.get(c.id) ?? [];
        // the store price closest to what the receipt shows
        const latestPrice = seen.length
          ? seen.reduce((best, p) => (Math.abs(p - unitPrice) < Math.abs(best - unitPrice) ? p : best))
          : undefined;
        const g = goldBySilver.get(c.id);
        return {
          silverProductId: c.id,
          rawString: c.rawString,
          productName: g?.name ?? undefined,
          productNameEn: g?.nameEn ?? undefined,
          productImageUrl: g?.imageUrl ?? undefined,
          goldProductId: g?.goldProductId ?? undefined,
          latestPrice,
          priceMatches: latestPrice === unitPrice,
        };
      })
      // a cut name's listings differ by little but the price; word-overlap
      // ones keep their ranking, the same price first
      .sort(isPrefixed ? compareSuggestions(unitPrice) : (a, b) => Number(b.priceMatches) - Number(a.priceMatches));
  }

  /**
   * The user's pick from a line's suggestions. The line gets that listing's
   * gold product, and the chain's code printed on the receipt is written
   * onto the listing, so the next receipt with it matches by code. A line
   * already matched takes the new product instead (Change product).
   */
  async matchLine(
    userId: string,
    receiptId: string,
    lineId: string,
    input: TMatchReceiptLineInput,
  ): Promise<IReceiptLineWithProduct> {
    const { receipt, line } = await this.ownedLine(userId, receiptId, lineId);
    const [silver] = await this.db
      .select({ id: silverProducts.id, chainId: silverProducts.chainId, chainSku: silverProducts.chainSku })
      .from(silverProducts)
      .where(eq(silverProducts.id, input.silverProductId));
    // only a listing of the receipt's own chain can be what was bought
    if (!silver || !receipt.chainId || silver.chainId !== receipt.chainId) {
      throw new UnprocessableEntityException('That product is not sold by this store');
    }
    const [link] = await this.db
      .select({
        goldProductId: silverProductsGoldProduct.goldProductId,
        name: goldProducts.canonicalName,
        nameEn: goldProducts.canonicalNameEn,
        imageUrl: goldProducts.imageUrl,
      })
      .from(silverProductsGoldProduct)
      .innerJoin(goldProducts, eq(goldProducts.id, silverProductsGoldProduct.goldProductId))
      .where(eq(silverProductsGoldProduct.silverProductId, silver.id));
    if (!link) {
      throw new UnprocessableEntityException('That product is not in the catalog yet');
    }

    if (line.chainSku && !silver.chainSku) {
      // same caveat as resolveLines: a code already learned for another
      // listing of the chain is left alone
      try {
        await this.db
          .update(silverProducts)
          .set({ chainSku: line.chainSku, updatedBy: userId, updatedByProvider: null, updatedByModel: null })
          .where(eq(silverProducts.id, silver.id));
      } catch (error) {
        if (!isUniqueViolation(error)) {
          throw error;
        }
      }
    }

    const previousGoldId = line.goldProductId;
    // priced from the archive like an automatic match
    const priced = await this.withDatabasePrice(toParsedLine(line), silver.id, {
      storeId: receipt.storeId ?? undefined,
      purchasedAt: receipt.purchasedAt,
    });
    const isCounted = receipt.saved && receipt.parseStatus === ReceiptParseStatusEnum.Ok;
    // both or neither: a changed product also moves its purchase in the stats
    await this.db.transaction(async (tx) => {
      await tx
        .update(receiptLines)
        .set({
          goldProductId: link.goldProductId,
          listedPrice: priced.listedPrice?.toFixed(2) ?? null,
          packUnits: priced.packUnits ?? null,
          // choosing the product it already had confirms the automatic match
          ...(previousGoldId !== link.goldProductId ? { handPicked: true } : {}),
        })
        .where(eq(receiptLines.id, line.id));
      if (isCounted && previousGoldId != null && previousGoldId !== link.goldProductId) {
        await this.rebuildStats(tx, userId, [previousGoldId, link.goldProductId], receipt.createdAt);
      }
    });

    // (prices are never changed, so this only settles a receipt whose read
    // lines already add up) — kept for receipts stored before 0088:
    // the corrected price can make a total_mismatch receipt add up: it's ok
    // now, and its matched lines (this one included) reach the stats
    // (a draft is settled and counted by save() instead)
    if (
      receipt.saved &&
      receipt.parseStatus === ReceiptParseStatusEnum.TotalMismatch &&
      (await this.settleIfAddsUp(userId, receipt))
    ) {
      return toReceiptLine({
        ...line,
        listedPrice: priced.listedPrice?.toFixed(2) ?? null,
        packUnits: priced.packUnits ?? null,
        goldProductId: link.goldProductId,
        productName: link.name,
        productNameEn: link.nameEn,
        productImageUrl: link.imageUrl,
      });
    }

    // a line that was unmatched never reached the stats: count it now
    if (isCounted && previousGoldId == null) {
      await this.recomputeStats(
        this.db,
        userId,
        [{ ...toParsedLine(line), packUnits: priced.packUnits, goldProductId: link.goldProductId }],
        receipt.purchasedAt,
      ).catch(this.onStatsFailed);
    }

    return toReceiptLine({
      ...line,
      listedPrice: priced.listedPrice?.toFixed(2) ?? null,
      packUnits: priced.packUnits ?? null,
      goldProductId: link.goldProductId,
      productName: link.name,
      productNameEn: link.nameEn,
      productImageUrl: link.imageUrl,
    });
  }

  /**
   * One line of a draft matched automatically, as the upload matches lines
   * (resolveLines), so the website can show "3 / 10" while it runs. A line
   * already matched, or a saved receipt's line, is returned as it is.
   */
  async resolveLine(userId: string, receiptId: string, lineId: string): Promise<IReceiptLineWithProduct> {
    const { receipt, line } = await this.ownedLine(userId, receiptId, lineId);
    if (!receipt.saved && line.goldProductId == null && receipt.chainId) {
      const [resolved] = await this.resolveLines([toParsedLine(line)], receipt.chainId, userId, {
        storeId: receipt.storeId ?? undefined,
        purchasedAt: receipt.purchasedAt,
      });
      // a miss is recorded too (matchedBy), for the matching report
      await this.db
        .update(receiptLines)
        .set({
          matchedBy: resolved.matchedBy,
          ...(resolved.goldProductId
            ? {
                goldProductId: resolved.goldProductId,
                listedPrice: resolved.listedPrice?.toFixed(2) ?? null,
                packUnits: resolved.packUnits ?? null,
              }
            : {}),
        })
        .where(eq(receiptLines.id, line.id));
    }
    const [row] = await this.db
      .select({
        line: receiptLines,
        productName: goldProducts.canonicalName,
        productNameEn: goldProducts.canonicalNameEn,
        productImageUrl: goldProducts.imageUrl,
      })
      .from(receiptLines)
      .leftJoin(goldProducts, eq(goldProducts.id, receiptLines.goldProductId))
      .where(eq(receiptLines.id, line.id));
    return toReceiptLine({
      ...row.line,
      productName: row.productName,
      productNameEn: row.productNameEn,
      productImageUrl: row.productImageUrl,
    });
  }

  /**
   * Stores a draft: it's listed from now on, its status is settled from the
   * (printed) lines, it replaces an earlier saved scan of the same paper, an
   * ok receipt's matched lines reach the stats, and its matched products are
   * followed with the bell off. All of it or none, so Save can simply be
   * pressed again. A product in `notFollowed` (unticked in the scan) that the
   * user didn't have yet is counted but muted. Saving a saved receipt only
   * follows.
   */
  async save(userId: string, receiptId: string, notFollowed: string[] = []): Promise<ISavedReceipt> {
    return this.db.transaction(async (tx) => {
      // locked against discardDraft() and another save()
      const [receipt] = await tx
        .select()
        .from(receipts)
        .where(and(eq(receipts.id, receiptId), eq(receipts.userId, userId)))
        .for('update');
      if (!receipt) {
        throw new NotFoundException('Receipt not found');
      }
      const lines = await tx.select().from(receiptLines).where(eq(receiptLines.receiptId, receiptId));
      const unticked = new Set(notFollowed);
      const followed = [
        ...new Set(lines.map((l) => l.goldProductId).filter((id): id is string => id != null && !unticked.has(id))),
      ].sort();
      // before the stats, which add rows of their own
      const before = followed.length
        ? await tx
            .select({ id: userProductStats.goldProductId })
            .from(userProductStats)
            .where(
              and(
                eq(userProductStats.userId, userId),
                eq(userProductStats.muted, false),
                inArray(userProductStats.goldProductId, followed),
              ),
            )
        : [];
      const stored = receipt.saved ? receipt : await this.storeDraft(tx, receipt, lines, unticked);
      await this.followQuietly(tx, userId, followed);
      return { ...toReceipt(stored), addedCount: followed.length - before.length };
    });
  }

  private async storeDraft(
    tx: TStatsDb,
    draft: typeof receipts.$inferSelect,
    lines: (typeof receiptLines.$inferSelect)[],
    notFollowed: ReadonlySet<string>,
  ): Promise<typeof receipts.$inferSelect> {
    const parsed = lines.map(toParsedLine);
    // manual (no total read, or no lines) stays manual
    const parseStatus =
      draft.parseStatus === ReceiptParseStatusEnum.Manual
        ? ReceiptParseStatusEnum.Manual
        : Math.abs(sum(parsed.map((l) => l.lineTotal)) - Number(draft.total)) > TOTAL_TOLERANCE
          ? ReceiptParseStatusEnum.TotalMismatch
          : ReceiptParseStatusEnum.Ok;

    const [earlier] = await tx
      .select()
      .from(receipts)
      .where(
        and(
          eq(receipts.deviceSerial, draft.deviceSerial),
          eq(receipts.receiptNumber, draft.receiptNumber),
          eq(receipts.saved, true),
        ),
      )
      .for('update');
    const earlierLines = earlier
      ? await tx.select().from(receiptLines).where(eq(receiptLines.receiptId, earlier.id))
      : [];
    if (earlier) await this.deleteRows(tx, earlier.id);

    const [stored] = await tx
      .update(receipts)
      .set({
        saved: true,
        parseStatus,
        vatTotal: sum(parsed.map((l) => deriveLineVat(l.lineTotal, l.vatClass))).toFixed(2),
      })
      .where(eq(receipts.id, draft.id))
      .returning();

    if (earlier?.parseStatus === ReceiptParseStatusEnum.Ok) {
      // it became ok while it was scanned again (a line matched by hand), so
      // it's in the stats: count these products over instead of twice
      const goldIds = [
        ...new Set([...earlierLines, ...lines].map((l) => l.goldProductId).filter((id): id is string => id != null)),
      ];
      if (goldIds.length > 0) await this.rebuildStats(tx, draft.userId, goldIds, earlier.createdAt, notFollowed);
    } else if (parseStatus === ReceiptParseStatusEnum.Ok) {
      await this.recomputeStats(
        tx,
        draft.userId,
        lines
          .filter((l) => l.goldProductId != null)
          .map((l) => ({ ...toParsedLine(l), goldProductId: l.goldProductId as string })),
        draft.purchasedAt,
        notFollowed,
      );
    }
    return stored;
  }

  /**
   * A scan's products on My products, the bell off when they weren't there
   * (regular scans mustn't flood people); ones already followed keep theirs.
   */
  private async followQuietly(db: TStatsDb, userId: string, ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    await db
      .insert(userProductStats)
      .values(ids.map((goldProductId) => ({ userId, goldProductId, muted: false, notify: false })))
      .onConflictDoUpdate({
        target: [userProductStats.userId, userProductStats.goldProductId],
        set: {
          muted: false,
          notify: sql`${userProductStats.notify} and not ${userProductStats.muted}`,
          updatedAt: new Date(),
        },
      });
  }

  /** A total_mismatch receipt whose lines now add up to its total becomes ok (VAT re-derived) and its matched lines are counted in the stats. */
  private async settleIfAddsUp(userId: string, receipt: { id: string; purchasedAt: Date }): Promise<boolean> {
    const [row] = await this.db.select({ total: receipts.total }).from(receipts).where(eq(receipts.id, receipt.id));
    const lines = await this.db.select().from(receiptLines).where(eq(receiptLines.receiptId, receipt.id));
    const parsed = lines.map(toParsedLine);
    if (!row || Math.abs(sum(parsed.map((l) => l.lineTotal)) - Number(row.total)) > TOTAL_TOLERANCE) {
      return false;
    }
    await this.db
      .update(receipts)
      .set({
        parseStatus: ReceiptParseStatusEnum.Ok,
        vatTotal: sum(parsed.map((l) => deriveLineVat(l.lineTotal, l.vatClass))).toFixed(2),
      })
      .where(eq(receipts.id, receipt.id));
    await this.recomputeStats(
      this.db,
      userId,
      lines
        .filter((l) => l.goldProductId != null)
        .map((l) => ({ ...toParsedLine(l), goldProductId: l.goldProductId as string })),
      receipt.purchasedAt,
    ).catch(this.onStatsFailed);
    return true;
  }

  /**
   * The receipt's store and chain. A known fiscal device gives both. Else the
   * printed tax number gives the chain (when it names exactly one) and the
   * header address the store; a store found that way is remembered for the
   * device, so the next receipt from that till resolves directly. With no
   * known number the printed shop name gives the chain (chainByName); that
   * store isn't remembered, a name being weaker than a number.
   */
  private async resolveStore(
    deviceSerial: string,
    taxNumbers: string[],
    headerLines: string[],
    itemNames: string[],
    mayAskAi: boolean,
  ): Promise<{ storeId?: string; chainId: string } | undefined> {
    const [device] = await this.db
      .select({ storeId: fiscalDevices.storeId, chainId: stores.chainId })
      .from(fiscalDevices)
      .innerJoin(stores, eq(stores.id, fiscalDevices.storeId))
      .where(eq(fiscalDevices.serial, deviceSerial));
    if (device) return device;

    // a misread digit or two (website OCR) still finds the chain: each read
    // number goes to the closest known one (the table holds a few dozen rows)
    const known = taxNumbers.length === 0
      ? []
      : await this.db
          .select({ chainId: chainTaxNumbers.chainId, taxNumber: chainTaxNumbers.taxNumber })
          .from(chainTaxNumbers);
    const matched = taxNumbers
      .map((read) => closestTaxNumber(read, known.map((k) => k.taxNumber)))
      .filter((n): n is string => !!n);
    const chainIds = [...new Set(known.filter((k) => matched.includes(k.taxNumber)).map((k) => k.chainId))];
    if (chainIds.length > 1) return undefined;
    const byNumber = chainIds.length === 1;
    const chainId = byNumber ? chainIds[0] : await this.chainByName(headerLines, itemNames, mayAskAi);
    if (!chainId) return undefined;

    const chainStores = await this.db
      .select({ id: stores.id, address: stores.address, name: stores.name })
      .from(stores)
      .where(eq(stores.chainId, chainId));
    const storeId = matchStoreByAddress(headerLines, chainStores);
    if (storeId && byNumber) {
      await this.db.insert(fiscalDevices).values({ serial: deviceSerial, storeId }).onConflictDoNothing();
    }
    return { storeId, chainId };
  }

  /**
   * The chain whose name the header prints, else (when allowed) the model's
   * pick from the same lines. A name that is also an ordinary word, and any
   * pick by the model, counts only when the chain lists something on the
   * receipt.
   */
  private async chainByName(headerLines: string[], itemNames: string[], mayAskAi: boolean): Promise<string | undefined> {
    const lines = shopLines(headerLines);
    const named = chainByPrintedName(lines);
    if (!named && (!mayAskAi || lines.length === 0)) return undefined;
    const enabled = await this.db
      .select({ id: chains.id, slug: chains.slug, name: chains.name })
      .from(chains)
      .where(eq(chains.enabled, true));
    const slug = named?.slug ?? (await guessChainFromHeader(lines, enabled));
    const chain = enabled.find((c) => c.slug === slug);
    if (!chain) return undefined;

    if (named?.sure !== true && !(await this.listsAnyOf(chain.id, itemNames))) return undefined;
    return chain.id;
  }

  /** Whether a listing of the chain starts with one of these receipt names (registers cut names short). */
  private async listsAnyOf(chainId: string, itemNames: string[]): Promise<boolean> {
    const keys = [...new Set(itemNames.map((name) => receiptMatchKey(name)))].filter((key) => key.length >= PREFIX_MIN_KEY);
    if (keys.length === 0) return false;
    const normalized = sql`regexp_replace(translate(lower(${silverProducts.rawString}), ${KEY_FROM}, ${KEY_TO}), '[^a-z0-9]', '', 'g')`;
    const [hit] = await this.db
      .select({ id: silverProducts.id })
      .from(silverProducts)
      .where(and(eq(silverProducts.chainId, chainId), or(...keys.map((key) => sql`${normalized} like ${`${key}%`}`))))
      .limit(1);
    return Boolean(hit);
  }

  /** The receipt (with its store's chain) and one of its lines; 404 for someone else's receipt, as get() does. */
  private async ownedLine(userId: string, receiptId: string, lineId: string) {
    const [receipt] = await this.db
      .select({
        id: receipts.id,
        storeId: receipts.storeId,
        chainId: receipts.chainId,
        purchasedAt: receipts.purchasedAt,
        parseStatus: receipts.parseStatus,
        saved: receipts.saved,
        createdAt: receipts.createdAt,
      })
      .from(receipts)
      .leftJoin(stores, eq(stores.id, receipts.storeId))
      .where(and(eq(receipts.id, receiptId), eq(receipts.userId, userId)));
    if (!receipt) {
      throw new NotFoundException('Receipt not found');
    }
    const [line] = await this.db
      .select()
      .from(receiptLines)
      .where(and(eq(receiptLines.id, lineId), eq(receiptLines.receiptId, receiptId)));
    if (!line) {
      throw new NotFoundException('Line not found');
    }
    return { receipt, line };
  }

  /**
   * Spend per month and the top products by spend, from the user's own ok
   * receipts only. Lines that never resolved to a gold product are grouped
   * by their raw receipt text, so they still show up.
   */
  async spending(userId: string): Promise<ISpendingSummary> {
    const ownOkReceipts = and(
      eq(receipts.userId, userId),
      eq(receipts.parseStatus, ReceiptParseStatusEnum.Ok),
      eq(receipts.saved, true),
    );

    // bucket by the Skopje calendar month, not the DB session's zone (UTC):
    // a purchase at 00:30 on 1 Oct Skopje time is 22:30 UTC on 30 Sep.
    // sql.raw, not a bound parameter: the same expression appears in SELECT
    // and GROUP BY, and two different $n params would make Postgres reject
    // the GROUP BY. The value is a constant, never user input.
    const month = sql<string>`to_char(date_trunc('month', ${receipts.purchasedAt} at time zone ${sql.raw(`'${RECEIPT_TIME_ZONE}'`)}), 'YYYY-MM')`;
    const months = await this.db
      .select({
        month,
        total: sql<string>`sum(${receipts.total})`,
        receiptCount: sql<number>`count(*)::int`,
      })
      .from(receipts)
      .where(ownOkReceipts)
      .groupBy(month)
      .orderBy(desc(month))
      .limit(SPENDING_MONTHS);

    const name = sql<string>`coalesce(${goldProducts.canonicalName}, ${receiptLines.rawString})`;
    const lineSpend = sql<string>`sum(${receiptLines.lineTotal})`;
    const purchaseDay = sql`to_char(${receipts.purchasedAt} at time zone ${sql.raw(`'${RECEIPT_TIME_ZONE}'`)}, 'YYYY-MM-DD')`;
    const topProducts = await this.db
      .select({
        goldProductId: receiptLines.goldProductId,
        name,
        purchaseDays: sql<string[]>`(array_agg(distinct ${purchaseDay} order by ${purchaseDay} desc))[1:5]`,
        total: lineSpend,
        qty: sql<string>`sum(${receiptLines.qty})`,
        lineCount: sql<number>`count(*)::int`,
      })
      .from(receiptLines)
      .innerJoin(receipts, eq(receipts.id, receiptLines.receiptId))
      .leftJoin(goldProducts, eq(goldProducts.id, receiptLines.goldProductId))
      .where(ownOkReceipts)
      .groupBy(receiptLines.goldProductId, name)
      .orderBy(desc(lineSpend))
      .limit(SPENDING_TOP_PRODUCTS);

    const { all: worthToday } = await this.worthToday(userId);
    return {
      ...(worthToday ? { worthToday } : {}),
      months: months.map((m) => ({
        month: m.month,
        total: Number(m.total),
        receiptCount: Number(m.receiptCount),
      })),
      topProducts: topProducts.map((p) => ({
        goldProductId: p.goldProductId ?? undefined,
        name: p.name,
        total: Number(p.total),
        qty: Number(p.qty),
        lineCount: Number(p.lineCount),
        purchaseDays: p.goldProductId ? p.purchaseDays : undefined,
      })),
    };
  }

  /**
   * One Skopje month of the user's ok receipts, by chain (what was paid) and
   * by category (the lines' totals; the rest is `uncategorized`).
   */
  async spendingBreakdown(userId: string, { month, days }: TSpendingBreakdownQuery): Promise<ISpendingBreakdown> {
    const inMonth = this.spentIn(userId, month, days);
    const [chainRows, categoryRows] = (await Promise.all([
      this.db.execute(sql`
        select c.id, c.name, c.slug, c.logo_url, c.logo_on_dark,
               sum(r.total)::float8 as total, count(*)::int as receipts
        from receipts r left join chains c on c.id = r.chain_id
        where ${inMonth}
        group by c.id order by total desc
      `),
      this.db.execute(sql`
        select c.id, c.name, c.name_en,
               (select t.name from category_translations t where t.category_id = c.id and t.locale = 'sq') as name_sq,
               d.id as department_id, d.name as department, d.name_en as department_en,
               (select t.name from category_translations t where t.category_id = d.id and t.locale = 'sq') as department_sq,
               sum(rl.line_total)::float8 as total
        from receipts r
        join receipt_lines rl on rl.receipt_id = r.id
        join gold_products g on g.id = rl.gold_product_id
        join categories c on c.id = g.category_id
        join categories d on d.id = coalesce(c.parent_id, c.id)
        where ${inMonth}
        group by c.id, d.id order by total desc
      `),
    ])) as unknown as [ISpendingChainRow[], ISpendingCategoryRow[]];
    return buildSpendingBreakdown(month, chainRows, categoryRows);
  }

  /**
   * What is behind one part of the breakdown: a category's products (that
   * category itself, not the ones under it), or without one the single lines
   * no category explains, with the receipt each can be sorted on.
   */
  async spendingItems(userId: string, { month, categoryId }: TSpendingItemsQuery): Promise<ISpendingItems> {
    const inMonth = this.spentIn(userId, month);
    const rows = (await this.db.execute(
      categoryId
        ? sql`
          select g.id as gold_product_id, g.canonical_name as name, g.canonical_name_en as name_en, g.image_url,
                 sum(rl.line_total)::float8 as total, sum(rl.qty)::float8 as qty, count(*)::int as lines
          from receipts r
          join receipt_lines rl on rl.receipt_id = r.id
          join gold_products g on g.id = rl.gold_product_id
          where ${inMonth} and g.category_id = ${categoryId}::uuid
          group by g.id order by total desc, name limit ${SPENDING_ITEMS_MAX}`
        : sql`
          select g.id as gold_product_id, coalesce(g.canonical_name, rl.raw_string) as name, g.canonical_name_en as name_en, g.image_url,
                 rl.line_total::float8 as total, rl.qty::float8 as qty, 1 as lines,
                 r.id as receipt_id, r.purchased_at, c.name as chain
          from receipts r
          join receipt_lines rl on rl.receipt_id = r.id
          left join gold_products g on g.id = rl.gold_product_id
          left join chains c on c.id = r.chain_id
          where ${inMonth} and g.category_id is null
          order by total desc, name limit ${SPENDING_ITEMS_MAX}`,
    )) as unknown as ISpendingItemRow[];
    return { items: rows.map(toSpendingItem) };
  }

  /** the user's receipts (as `r`) that count as spending in a Skopje month, or in its first `days` */
  private spentIn(userId: string, month: string, days?: number): SQL {
    return sql`r.user_id = ${userId} and r.saved and r.parse_status = ${ReceiptParseStatusEnum.Ok}
      and to_char(r.purchased_at at time zone ${sql.raw(`'${RECEIPT_TIME_ZONE}'`)}, 'YYYY-MM') = ${month}
      ${days ? sql`and extract(day from r.purchased_at at time zone ${sql.raw(`'${RECEIPT_TIME_ZONE}'`)}) <= ${days}` : sql``}`;
  }

  /**
   * The user's saved, parsed receipts (all, or `receiptIds`) priced on the
   * latest gold_chain_prices day: a matched line at today's price × its
   * quantity, at the receipt's chain and at the cheapest chain; a line with
   * no price there today (and an unmatched one) counts at what was paid, so
   * each total covers the whole receipt. Per receipt and summed.
   */
  private async worthToday(
    userId: string,
    receiptIds?: string[],
  ): Promise<{ byReceipt: Map<string, IReceiptWorthToday>; all?: IReceiptWorthToday }> {
    const byReceipt = new Map<string, IReceiptWorthToday>();
    if (receiptIds && receiptIds.length === 0) return { byReceipt };
    const only = receiptIds
      ? sql`and r.id in (${sql.join(
          receiptIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})`
      : sql``;
    const rows = (await this.db.execute(sql`
      with latest as (select max(day) as day from gold_chain_prices),
      today as (
        select g.gold_product_id, g.chain_id, min(g.price) as price
        from gold_chain_prices g, latest
        where g.day = latest.day and not g.second_class and not g.short_dated and not g.reduced
        group by 1, 2
      ),
      cheapest as (select gold_product_id, min(price) as price from today group by 1),
      own as (
        select r.id, r.chain_id, r.total::float8 as total
        from receipts r
        -- the totals take fully read receipts only; one receipt's own figures
        -- show even when its lines don't add up (the gap counts at what was paid)
        where r.user_id = ${userId} and r.saved ${receiptIds ? sql`` : sql`and r.parse_status = ${ReceiptParseStatusEnum.Ok}`} ${only}
      ),
      lines as (
        select o.id, rl.gold_product_id as gold,
               rl.line_total::float8 as paid,
               ${PACKS_BOUGHT} * t.price as at_chain,
               ${PACKS_BOUGHT} * c.price as at_cheapest
        from own o
        join receipt_lines rl on rl.receipt_id = o.id and rl.gold_product_id is not null
        left join today t on t.gold_product_id = rl.gold_product_id and t.chain_id = o.chain_id
        left join cheapest c on c.gold_product_id = rl.gold_product_id
      )
      select o.id, o.total, (select day::text from latest) as day,
             coalesce(sum(l.at_chain - l.paid) filter (where l.at_chain is not null), 0) as chain_delta,
             count(distinct l.gold) filter (where l.at_chain is not null)::int as chain_lines,
             coalesce(sum(l.at_cheapest - l.paid) filter (where l.at_cheapest is not null), 0) as cheapest_delta,
             count(distinct l.gold) filter (where l.at_cheapest is not null)::int as cheapest_lines,
             count(distinct l.gold)::int as matched_lines
      from own o
      left join lines l on l.id = o.id
      group by o.id, o.total
    `)) as unknown as {
      id: string;
      total: number;
      day: string | null;
      chain_delta: number;
      chain_lines: number;
      cheapest_delta: number;
      cheapest_lines: number;
      matched_lines: number;
    }[];
    const round = (n: number) => Math.round(n * 100) / 100;
    // listed receipts: each one at every other chain today
    const perChain = new Map<string, IReceiptChainToday[]>();
    if (receiptIds) {
      const chainRows = (await this.db.execute(sql`
        with latest as (select max(day) as day from gold_chain_prices),
        today as (
          select g.gold_product_id, g.chain_id, min(g.price) as price
          from gold_chain_prices g, latest
          where g.day = latest.day and not g.second_class and not g.short_dated and not g.reduced
          group by 1, 2
        )
        select r.id, ch.id as chain_id, ch.name, ch.slug, ch.logo_url, ch.logo_on_dark,
               r.total::float8 + sum(${PACKS_BOUGHT} * t.price - rl.line_total::float8) as total,
               count(distinct rl.gold_product_id)::int as found,
               coalesce(sum(${PACKS_BOUGHT} * (own.price - t.price)), 0) as saving,
               count(distinct own.gold_product_id)::int as compared
        from receipts r
        join receipt_lines rl on rl.receipt_id = r.id and rl.gold_product_id is not null
        join today t on t.gold_product_id = rl.gold_product_id
        join chains ch on ch.id = t.chain_id
        left join today own on own.gold_product_id = rl.gold_product_id and own.chain_id = r.chain_id
        where r.user_id = ${userId} and r.saved ${only} and t.chain_id is distinct from r.chain_id
        group by r.id, r.total, ch.id, ch.name, ch.slug, ch.logo_url, ch.logo_on_dark
      `)) as unknown as { id: string; chain_id: string; name: string; slug: string; logo_url: string | null; logo_on_dark: boolean; total: number; found: number; saving: number; compared: number }[];
      for (const c of chainRows) {
        const list = perChain.get(c.id) ?? [];
        list.push({
          chainId: c.chain_id,
          name: c.name,
          slug: c.slug,
          ...(c.logo_url ? { logoUrl: c.logo_url } : {}),
          ...(c.logo_on_dark ? { logoOnDark: true } : {}),
          total: round(Number(c.total)),
          found: Number(c.found),
          saving: round(Number(c.saving)),
          compared: Number(c.compared),
        });
        perChain.set(c.id, list);
      }
    }
    let all: IReceiptWorthToday | undefined;
    for (const row of rows) {
      if (!row.day) continue;
      const paid = Number(row.total);
      const worth: IReceiptWorthToday = {
        day: row.day,
        paid,
        atChain: round(paid + Number(row.chain_delta)),
        atChainLines: Number(row.chain_lines),
        cheapest: round(paid + Number(row.cheapest_delta)),
        cheapestLines: Number(row.cheapest_lines),
        matchedLines: Number(row.matched_lines),
      };
      // every other chain carrying at least half the matched lines (fewer
      // and its total is mostly what was paid), cheapest first
      const chains = (perChain.get(row.id) ?? [])
        .filter((c) => c.found * 2 >= worth.matchedLines!)
        .sort((a, b) => a.total - b.total || b.found - a.found);
      if (receiptIds && chains.length) worth.chains = chains;
      byReceipt.set(row.id, worth);
      all = all
        ? {
            day: worth.day,
            paid: round(all.paid + worth.paid),
            atChain: round(all.atChain + worth.atChain),
            atChainLines: all.atChainLines + worth.atChainLines,
            cheapest: round(all.cheapest + worth.cheapest),
            cheapestLines: all.cheapestLines + worth.cheapestLines,
            matchedLines: (all.matchedLines ?? 0) + (worth.matchedLines ?? 0),
          }
        : worth;
    }
    return { byReceipt, all };
  }

  /**
   * The user's saved, parsed receipts (all, or one) as a basket: each
   * matched line's gold product, quantity and chain, priced week by week
   * over the last `weeks` at the median of that chain's store prices (from
   * the `price_stores` spans of its listings). A week with no price carries
   * the nearest known one; a line never priced, and every unmatched line,
   * counts at what was paid. Weeks before any price history are left out.
   */
  async costOverTime(userId: string, query: TCostOverTimeQuery): Promise<ICostOverTime> {
    const only = query.receiptId ? sql`and r.id = ${query.receiptId}::uuid` : sql``;
    // all receipts: fully read ones only; one receipt: even when its lines
    // don't add up (the gap counts at what was paid, like an unmatched line)
    const ok = query.receiptId ? sql`` : sql`and r.parse_status = ${ReceiptParseStatusEnum.Ok}`;
    const own = sql`r.user_id = ${userId} and r.saved ${ok} ${only}`;
    const [head] = (await this.db.execute(sql`
      select coalesce(sum(r.total), 0)::float8 as paid,
             min((r.purchased_at at time zone ${sql.raw(`'${RECEIPT_TIME_ZONE}'`)})::date)::text as purchased_on,
             count(*)::int as receipts
      from receipts r where ${own}
    `)) as unknown as { paid: number; purchased_on: string | null; receipts: number }[];
    if (query.receiptId && !head?.receipts) throw new NotFoundException('Receipt not found');
    const basket = (await this.db.execute(sql`
      select rl.gold_product_id as g, r.chain_id as c,
             sum(${PACKS_BOUGHT}) as q, sum(rl.line_total)::float8 as paid
      from receipts r
      join receipt_lines rl on rl.receipt_id = r.id
      where ${own} and rl.gold_product_id is not null and r.chain_id is not null
      group by 1, 2
    `)) as unknown as { g: string; c: string; q: number; paid: number }[];
    const weeks = (await this.db.execute(sql`
      select generate_series(
        date_trunc('week', current_date - ${(query.weeks - 1) * 7}::int)::date,
        date_trunc('week', current_date)::date,
        interval '1 week'
      )::date::text as w
    `)) as unknown as { w: string }[];
    const observed =
      basket.length === 0
        ? []
        : ((await this.db.execute(sql`
      with basket(g, c) as (values ${sql.join(
        basket.map((b) => sql`(${b.g}::uuid, ${b.c}::uuid)`),
        sql`, `,
      )}),
      weeks as (
        select generate_series(
          date_trunc('week', current_date - ${(query.weeks - 1) * 7}::int)::date,
          date_trunc('week', current_date)::date,
          interval '1 week'
        )::date as w
      )
      select b.g, b.c, wk.w::text as w,
             percentile_cont(0.5) within group (order by pp.price::float8) as price
      from basket b
      join silver_products_gold_product sg on sg.gold_product_id = b.g
      join raw_products rp on rp.silver_product_id = sg.silver_product_id and rp.chain_id = b.c
      join prices pp on pp.raw_product_id = rp.id
      join price_stores ps on ps.price_id = pp.id
      join weeks wk on ps.first_seen <= wk.w + 6 and ps.last_seen >= wk.w
      group by 1, 2, 3
    `)) as unknown as { g: string; c: string; w: string; price: number }[]);
    return buildCostWeeks({
      weekStarts: weeks.map((w) => w.w),
      basket,
      observed,
      paid: Number(head?.paid ?? 0),
      purchasedOn: query.receiptId ? (head?.purchased_on ?? undefined) : undefined,
    });
  }

  /**
   * "If you shopped only at…": the products on the user's saved, fully read
   * receipts, in the quantities bought, at every chain now against 3, 6 and
   * 12 months ago. Prices are gold_price_history's (each chain's daily
   * median), the one held longest in the week up to the date; now is the
   * history's newest day, the day before today's prices.
   */
  async inflationByChain(userId: string): Promise<IInflationByChain> {
    const basket = (await this.db.execute(sql`
      select rl.gold_product_id as g, r.chain_id as c,
             sum(${PACKS_BOUGHT}) as q, sum(rl.line_total)::float8 as paid
      from receipts r
      join receipt_lines rl on rl.receipt_id = r.id
      where r.user_id = ${userId} and r.saved and r.parse_status = ${ReceiptParseStatusEnum.Ok}
        and rl.gold_product_id is not null and r.chain_id is not null
      group by 1, 2 having sum(rl.qty) > 0
    `)) as unknown as { g: string; c: string; q: number; paid: number }[];
    if (basket.length === 0) return { products: 0, chains: [] };
    const ids = sql.join(
      [...new Set(basket.map((b) => b.g))].map((g) => sql`(${g}::uuid)`),
      sql`, `,
    );
    const months = sql.join([0, ...INFLATION_MONTHS].map((m) => sql`(${m}::int)`), sql`, `);
    const dates = (await this.db.execute(sql`
      select m.months, ((select max(last_day) from gold_price_history) - make_interval(months => m.months))::date::text as day
      from (values ${months}) m(months)
    `)) as unknown as { months: number; day: string | null }[];
    if (!dates[0]?.day) return { products: new Set(basket.map((b) => b.g)).size, chains: [] };
    const days = sql.join(dates.map((d) => sql`(${d.months}::int, ${d.day}::date)`), sql`, `);
    const [prices, firstDays, chainRows] = (await Promise.all([
      this.db.execute(sql`
        with basket(g) as (values ${ids}), at(months, day) as (values ${days}),
        held as (
          select h.gold_product_id as g, h.chain_id as c, at.months, h.price, max(h.last_day) as last_day,
                 sum(least(h.last_day, at.day) - greatest(h.first_day, at.day - ${INFLATION_WINDOW_DAYS - 1}::int) + 1) as days
          from basket b
          join gold_price_history h on h.gold_product_id = b.g
          join at on h.first_day <= at.day and h.last_day > at.day - ${INFLATION_WINDOW_DAYS}::int
          group by 1, 2, 3, 4
        )
        select distinct on (g, c, months) g, c, months, price::float8 as price
        from held order by g, c, months, days desc, last_day desc
      `),
      this.db.execute(sql`
        with basket(g) as (values ${ids})
        select h.chain_id as c, min(h.first_day)::text as day
        from basket b join gold_price_history h on h.gold_product_id = b.g group by 1
      `),
      this.db.execute(sql`select id, name, slug, logo_url, logo_on_dark from chains`),
    ])) as unknown as [
      { g: string; c: string; months: number; price: number }[],
      { c: string; day: string }[],
      IInflationChainRow[],
    ];
    return buildChainInflation({
      basket,
      prices,
      firstDays,
      dates: dates.map((d) => ({ months: d.months, day: d.day as string })),
      chains: chainRows,
    });
  }

  private summaryColumns() {
    return {
      id: receipts.id,
      userId: receipts.userId,
      storeId: receipts.storeId,
      deviceSerial: receipts.deviceSerial,
      receiptNumber: receipts.receiptNumber,
      purchasedAt: receipts.purchasedAt,
      total: receipts.total,
      vatTotal: receipts.vatTotal,
      parseStatus: receipts.parseStatus,
      saved: receipts.saved,
      storeName: stores.name,
      chainName: chains.name,
      chainLogoUrl: chains.logoUrl,
      chainLogoOnDark: chains.logoOnDark,
      lineCount: sql<number>`(select count(*)::int from ${receiptLines} where ${receiptLines.receiptId} = ${receipts.id})`,
      matchedCount: sql<number>`(select count(*)::int from ${receiptLines} where ${receiptLines.receiptId} = ${receipts.id} and ${receiptLines.goldProductId} is not null)`,
    };
  }

  /**
   * chainSku is a dictionary lookup (fast, exact) — the whole point of
   * docs/receipt-format.md's "no fuzzy matching needed" design. Falls back
   * to an exact rawString match only when the SKU itself isn't already
   * known for this chain, and on a rawString hit with no chainSku recorded
   * yet, WRITES the SKU back onto that silver row — every subsequent
   * receipt with the same SKU then hits the fast path, so the mapping gets
   * richer purely from real user scans, with no LLM call in this request
   * path. Fuzzy/LLM matching for anything neither lookup catches stays
   * offline in services/ingest, same separation of concerns as the rest of
   * this repo.
   *
   * Resolves to a GOLD product id, not a silver one: a silver row is
   * per-chain ("what does this chain call this item"), but a user's own
   * purchase history/stats need to be chain-agnostic (the same real
   * product bought at two different chains must count as the same
   * product) — see userProductStats.goldProductId. A silver row not yet
   * linked into a gold product (silverProducts is currently Vero+KAM only,
   * see build_silver_products.py's own docstring) resolves to no gold id
   * at all; the line is still stored, just left out of stats.
   */
  private async resolveLines(
    lines: IParsedReceiptLine[],
    chainId: string | undefined,
    userId: string,
    at: { storeId?: string; purchasedAt: Date },
  ): Promise<TResolvedLine[]> {
    if (!chainId) {
      return lines.map((line) => ({ ...line }));
    }

    let brands: Promise<string[]> | undefined;
    const chainBrands = () => (brands ??= this.listedFirstWords(chainId));
    const resolved: TResolvedLine[] = [];
    for (const line of lines) {
      let silverProductId: string | undefined;
      let matchedBy = ReceiptMatchStepEnum.None;

      if (line.chainSku) {
        const [bySku] = await this.db
          .select({ id: silverProducts.id })
          .from(silverProducts)
          .where(
            and(eq(silverProducts.chainId, chainId), eq(silverProducts.chainSku, line.chainSku)),
          );
        if (bySku) {
          silverProductId = bySku.id;
          matchedBy = ReceiptMatchStepEnum.Sku;
        }
      }

      if (!silverProductId) {
        const [byRaw] = await this.db
          .select({ id: silverProducts.id })
          .from(silverProducts)
          .where(
            and(eq(silverProducts.chainId, chainId), eq(silverProducts.rawString, line.rawString)),
          );
        if (byRaw) {
          silverProductId = byRaw.id;
          matchedBy = ReceiptMatchStepEnum.Name;
          if (line.chainSku) {
            // NOT YET VERIFIED: this whole chainSku-learning design assumes
            // a chain's SKU is the same for a product across every branch
            // (chainId, chainSku), not per-store — matches docs/receipt-
            // format.md's own framing and standard retail practice, but
            // there's no real receipt data yet to confirm it for MK fiscal
            // registers specifically. If it's actually store-specific, two
            // different stores' same-numbered-but-different products will
            // eventually collide on silver_products' (chainId, chainSku)
            // unique index right here — catch that loudly-but-gracefully
            // (skip the write-back, keep the correct rawString-based match)
            // rather than crashing the whole receipt upload over one line.
            try {
              await this.db
                .update(silverProducts)
                .set({ chainSku: line.chainSku, updatedBy: userId, updatedByProvider: null, updatedByModel: null })
                .where(eq(silverProducts.id, byRaw.id));
            } catch (error) {
              if (!isUniqueViolation(error)) {
                throw error;
              }
            }
          }
        }
      }

      if (!silverProductId) {
        // same name in another script (Spar: Cyrillic receipt, Latin-typed
        // price list); used only when exactly one listing of the chain matches
        const key = receiptMatchKey(line.rawString);
        if (key.length >= 6) {
          const byKey = await this.db
            .select({ id: silverProducts.id })
            .from(silverProducts)
            .where(
              and(
                eq(silverProducts.chainId, chainId),
                sql`regexp_replace(translate(lower(${silverProducts.rawString}), ${KEY_FROM}, ${KEY_TO}), '[^a-z0-9]', '', 'g') = ${key}`,
              ),
            )
            .limit(2);
          if (byKey.length === 1) {
            silverProductId = byKey[0].id;
            matchedBy = ReceiptMatchStepEnum.Script;
          }
        }
      }

      if (!silverProductId) {
        // near match for small wording changes (КРОФНИ vs KROFNA); the SQL
        // shortlist needs the longest word's stem and every number
        const tokens = nearMatchTokens(line.rawString);
        const stem = shortlistStem(tokens);
        if (stem && stem.length >= 4) {
          const normalized = sql`regexp_replace(translate(lower(${silverProducts.rawString}), ${KEY_FROM}, ${KEY_TO}), '[^a-z0-9]', '', 'g')`;
          const candidates = await this.db
            .select({ id: silverProducts.id, rawString: silverProducts.rawString })
            .from(silverProducts)
            .where(
              and(
                eq(silverProducts.chainId, chainId),
                sql`${normalized} like ${`%${stem}%`}`,
                ...[...tokens.numbers].map((n) => sql`${normalized} like ${`%${n}%`}`),
              ),
            )
            .limit(50);
          const hits = candidates.filter((c) => isNearMatch(tokens, nearMatchTokens(c.rawString)));
          if (hits.length === 1) {
            silverProductId = hits[0].id;
            matchedBy = ReceiptMatchStepEnum.Near;
          }
        }
      }

      if (!silverProductId) {
        // a name the register cut short (Vero prints ~20 characters: "ВИНО
        // СТОБИ АНТИГОНА" = white, rosé or red): listings starting with it,
        // narrowed to the ones priced at what the receipt shows on the
        // receipt date; used only when exactly one is left
        silverProductId = await this.matchByPrefixAndPrice(line, chainId, at);
        if (silverProductId) matchedBy = ReceiptMatchStepEnum.Prefix;
      }

      if (!silverProductId) {
        // the receipt adds a size or a word the price list leaves out (KAM:
        // "... ОБЕСКОСТЕНА ФИЛЕТА" vs "... ОБЕСКОСТЕНА"); kept only when the
        // archived price equals the receipt's and exactly one listing is left
        silverProductId = await this.matchByContainedAndPrice(line, chainId, at);
        if (silverProductId) matchedBy = ReceiptMatchStepEnum.Contained;
      }

      if (!silverProductId) {
        // an abbreviated name (dm: "БЕБИЛОВЕ ПАУЧ ПРА/БАН/ЈАБ 100Г" for
        // "... ПРАСКА БАНАНА И ЈАБОЛКА 100Г"): word starts in order, same
        // numbers, the receipt's price, fewest leftover words, one gold product
        silverProductId = await this.matchByAbbreviationAndPrice(line, chainId, at);
        if (silverProductId) matchedBy = ReceiptMatchStepEnum.Abbreviation;
      }

      // the brand misread ("ПРОИСИМО РАК.БЕЗ ЛАТ.СРЕ.ЦР.60П"): the same step
      // with the chain's own spelling of it
      const branded = silverProductId ? undefined : withKnownBrand(line.rawString, await chainBrands());
      if (!silverProductId && branded) {
        silverProductId = await this.matchByAbbreviationAndPrice({ ...line, rawString: branded }, chainId, at);
        if (silverProductId) matchedBy = ReceiptMatchStepEnum.Abbreviation;
      }

      if (!silverProductId) {
        // a Latin name printed in Cyrillic, maybe one sachet of the pack
        // (Zegin: "КЕС-ПРОВЕН УРГЕНТ Ц Евери" 30,37 of a 911 den box of 30)
        silverProductId = await this.matchByLatinPrefixAndPrice(line, chainId, at);
        if (silverProductId) matchedBy = ReceiptMatchStepEnum.Latin;
      }

      // website scans: Cyrillic read as Latin look-alikes ("CANYH" = САПУН);
      // the same name-based tries once more on the name read back as Cyrillic
      const lookalike = cyrillicLookalikes(line.rawString);
      if (!silverProductId && lookalike !== line.rawString) {
        const asCyrillic = { ...line, rawString: lookalike };
        silverProductId =
          (await this.matchByPrefixAndPrice(asCyrillic, chainId, at)) ??
          (await this.matchByContainedAndPrice(asCyrillic, chainId, at)) ??
          (await this.matchByAbbreviationAndPrice(asCyrillic, chainId, at));
        if (silverProductId) matchedBy = ReceiptMatchStepEnum.Lookalike;
      }

      if (!silverProductId) {
        // badly read names ("MAHAAPHHA" = МАНДАРИНА, "KAGE ГРАНД ron" = КАФЕ
        // ГРАНД ГОЛД): the most similar listing at the receipt's price
        silverProductId = await this.matchByFuzzyAndPrice(line, chainId, at);
        if (silverProductId) matchedBy = ReceiptMatchStepEnum.Fuzzy;
      }

      let goldProductId: string | undefined;
      let priced = line;
      if (silverProductId) {
        const [link] = await this.db
          .select({ goldProductId: silverProductsGoldProduct.goldProductId })
          .from(silverProductsGoldProduct)
          .where(eq(silverProductsGoldProduct.silverProductId, silverProductId));
        goldProductId = link?.goldProductId;
        if (!goldProductId) matchedBy = ReceiptMatchStepEnum.NotInCatalog;
        // the read price only found the product; what's stored is the chain's
        priced = await this.withDatabasePrice(line, silverProductId, at);
      }

      resolved.push({ ...priced, goldProductId, matchedBy });
    }
    return resolved;
  }

  private async matchByPrefixAndPrice(
    line: IParsedReceiptLine,
    chainId: string,
    at: { storeId?: string; purchasedAt: Date },
  ): Promise<string | undefined> {
    const candidates = await this.prefixCandidates(line.rawString, chainId);
    if (candidates.length === 0) {
      return undefined;
    }
    const prices = await this.storeOrChainPrices(candidates.map((c) => c.id), at);
    const hits = candidates.filter((c) => prices.get(c.id)?.includes(line.unitPrice));
    return hits.length === 1 ? hits[0].id : undefined;
  }

  /**
   * A Latin name printed in Cyrillic (receipt-latin-match.helpers.ts), whole
   * or one unit of the pack: listings starting with it at the receipt's
   * price, else ones whose pack price shared out gives it.
   */
  private async matchByLatinPrefixAndPrice(
    line: IParsedReceiptLine,
    chainId: string,
    at: { storeId?: string; purchasedAt: Date },
  ): Promise<string | undefined> {
    const candidates = await this.prefixCandidates(line.rawString, chainId, true);
    if (candidates.length === 0) {
      return undefined;
    }
    const prices = await this.storeOrChainPrices(candidates.map((c) => c.id), at);
    const whole = candidates.filter((c) => prices.get(c.id)?.includes(line.unitPrice));
    const hits = whole.length
      ? whole
      : candidates.filter((c) => prices.get(c.id)?.some((p) => packUnitsOf(line.unitPrice, p) !== undefined));
    return hits.length === 1 ? hits[0].id : undefined;
  }

  private async matchByContainedAndPrice(
    line: IParsedReceiptLine,
    chainId: string,
    at: { storeId?: string; purchasedAt: Date },
  ): Promise<string | undefined> {
    const tokens = nearMatchTokens(line.rawString);
    const stems = [...tokens.stems].filter((s) => s.length >= 3);
    if (stems.length < 3) {
      return undefined;
    }
    // shortlist: listings holding at least 3 of the receipt's word stems
    const normalized = sql`regexp_replace(translate(lower(${silverProducts.rawString}), ${KEY_FROM}, ${KEY_TO}), '[^a-z0-9]', '', 'g')`;
    const hitsSql = sql.join(
      stems.map((s) => sql`(${normalized} like ${`%${s}%`})::int`),
      sql` + `,
    );
    const shortlist = await this.db
      .select({ id: silverProducts.id, rawString: silverProducts.rawString })
      .from(silverProducts)
      .where(and(eq(silverProducts.chainId, chainId), sql`(${hitsSql}) >= 3`))
      .limit(CONTAINED_MAX_CANDIDATES);
    const candidates = shortlist.filter((c) => isContainedMatch(tokens, nearMatchTokens(c.rawString)));
    if (candidates.length === 0) {
      return undefined;
    }
    const prices = await this.storeOrChainPrices(candidates.map((c) => c.id), at);
    const hits = candidates.filter((c) => prices.get(c.id)?.includes(line.unitPrice));
    return hits.length === 1 ? hits[0].id : undefined;
  }

  /**
   * The line priced from our archive instead of the OCR: the listing's price
   * that day (store, else chain) that the read price could be (as read, or
   * with 8s and 6s as zeros), else its latest price closest to the read one;
   * the line total is quantity x that price. Unchanged when the archive has
   * no price for it.
   */
  // the chain's price for the matched listing, kept beside the printed one
  // (which is never changed): the read price when the archive has it (or a
  // misread 8/6-for-0 variant of it), else the nearest archived price
  private async withDatabasePrice<T extends IParsedReceiptLine>(
    line: T,
    silverProductId: string,
    at: { storeId?: string; purchasedAt: Date },
  ): Promise<T & { listedPrice?: number; packUnits?: number }> {
    const inWindow = (await this.storeOrChainPrices([silverProductId], at, FUZZY_DAYS_AFTER)).get(silverProductId) ?? [];
    if (inWindow.length === 0) {
      return line;
    }
    const readAs = zeroVariants(line.unitPrice.toFixed(2).replace('.', ',')).map((v) => v.value);
    let price = readAs.find((v) => inWindow.includes(v));
    if (price === undefined) {
      // one unit of the pack: the listed price is the pack's, shared out
      const packUnits = inWindow.map((p) => packUnitsOf(line.unitPrice, p)).find((n) => n !== undefined);
      if (packUnits !== undefined) return { ...line, listedPrice: line.unitPrice, packUnits };
      const latest = (await this.storeOrChainPrices([silverProductId], at)).get(silverProductId);
      const pool = latest?.length ? latest : inWindow;
      price = pool.reduce((a, b) => (Math.abs(b - line.unitPrice) < Math.abs(a - line.unitPrice) ? b : a));
    }
    return { ...line, listedPrice: price };
  }

  private async matchByFuzzyAndPrice(
    line: IParsedReceiptLine,
    chainId: string,
    at: { storeId?: string; purchasedAt: Date },
  ): Promise<string | undefined> {
    const key = fuzzyMatchKey(line.rawString);
    if (key.replace(/[^a-z]/g, '').length < 5) {
      return undefined;
    }
    const listingKey = sql`trim(regexp_replace(translate(translate(lower(${silverProducts.rawString}), ${KEY_FROM}, ${KEY_TO}), ${FOLD_FROM}, ${FOLD_TO}), '[^a-z0-9]+', ' ', 'g'))`;
    const similarity = sql<number>`similarity(${listingKey}, ${key})`;
    const candidates = await this.db
      .select({ id: silverProducts.id, similarity })
      .from(silverProducts)
      .where(and(eq(silverProducts.chainId, chainId), sql`${similarity} >= ${FUZZY_MIN_SIMILARITY}`))
      .orderBy(sql`${similarity} desc`)
      .limit(FUZZY_CANDIDATES);
    if (candidates.length === 0) {
      return undefined;
    }
    // the printed price can be misread too (47,88 for 47,00): 8s and 6s as zeros
    const wanted = new Set(zeroVariants(line.unitPrice.toFixed(2).replace('.', ',')).map((v) => v.value));
    const prices = await this.storeOrChainPrices(candidates.map((c) => c.id), at, FUZZY_DAYS_AFTER);
    const hits = candidates
      .filter((c) => prices.get(c.id)?.some((p) => wanted.has(p)))
      .map((c) => ({ id: c.id, similarity: Number(c.similarity) }));
    if (hits.length === 0) {
      return undefined;
    }
    const [best, next] = hits;
    if (next && best.similarity - next.similarity < FUZZY_MIN_LEAD) {
      // two lookalikes at that price: fine only when they're one product
      const links = await this.db
        .select({ goldProductId: silverProductsGoldProduct.goldProductId })
        .from(silverProductsGoldProduct)
        .where(inArray(silverProductsGoldProduct.silverProductId, [best.id, next.id]));
      const golds = new Set(links.map((l) => l.goldProductId));
      if (links.length < 2 || golds.size !== 1) {
        return undefined;
      }
    }
    return best.id;
  }

  /** the words that start several of the chain's listings: mostly brands */
  private async listedFirstWords(chainId: string): Promise<string[]> {
    const word = sql<string>`upper(split_part(trim(${silverProducts.rawString}), ' ', 1))`;
    const rows = await this.db
      .select({ word })
      .from(silverProducts)
      .where(eq(silverProducts.chainId, chainId))
      .groupBy(word)
      .having(sql`count(*) >= ${BRAND_MIN_LISTINGS}`);
    return rows.map((r) => r.word);
  }

  private async matchByAbbreviationAndPrice(
    line: IParsedReceiptLine,
    chainId: string,
    at: { storeId?: string; purchasedAt: Date },
  ): Promise<string | undefined> {
    const tokens = abbrevTokens(line.rawString);
    const word = abbrevShortlistWord(tokens);
    if (!word) {
      return undefined;
    }
    const normalized = sql`regexp_replace(translate(lower(${silverProducts.rawString}), ${KEY_FROM}, ${KEY_TO}), '[^a-z0-9]', '', 'g')`;
    const shortlist = await this.db
      .select({ id: silverProducts.id, rawString: silverProducts.rawString })
      .from(silverProducts)
      .where(
        and(
          eq(silverProducts.chainId, chainId),
          sql`${normalized} like ${`%${word}%`}`,
          ...[...tokens.numbers].map((n) => sql`${normalized} like ${`%${n}%`}`),
        ),
      )
      .limit(ABBREV_MAX_CANDIDATES);
    const scored = shortlist
      .map((c) => ({ id: c.id, leftover: abbrevLeftover(tokens, abbrevTokens(c.rawString)) }))
      .filter((c): c is { id: string; leftover: number } => c.leftover !== undefined);
    if (scored.length === 0) {
      return undefined;
    }
    const prices = await this.storeOrChainPrices(scored.map((c) => c.id), at);
    const priced = scored.filter((c) => prices.get(c.id)?.includes(line.unitPrice));
    if (priced.length === 0) {
      return undefined;
    }
    const best = Math.min(...priced.map((c) => c.leftover));
    const hits = priced.filter((c) => c.leftover === best);
    // the same product listed twice (OCR spellings "ДМ БИО" / "ДМБИО") is fine
    const links = await this.db
      .select({ goldProductId: silverProductsGoldProduct.goldProductId })
      .from(silverProductsGoldProduct)
      .where(inArray(silverProductsGoldProduct.silverProductId, hits.map((h) => h.id)));
    const golds = new Set(links.map((l) => l.goldProductId));
    if (hits.length === 1 || (golds.size === 1 && links.length === hits.length)) {
      return hits[0].id;
    }
    return undefined;
  }

  /**
   * latestPrices at the receipt's store, and for a listing that store's list
   * doesn't have in the window, the chain's other stores on their latest day.
   * KAM leaves items off a store's list while they're on its shelf (trout at
   * store 24: last listed 11 Sep, sold 9 Nov, listed at 29 other stores at
   * the receipt's price).
   */
  private async storeOrChainPrices(
    silverIds: string[],
    at: { storeId?: string; purchasedAt: Date },
    daysAfter?: number,
  ): Promise<Map<string, number[]>> {
    const prices = await this.latestPrices(silverIds, at, daysAfter);
    const missing = silverIds.filter((id) => !prices.has(id));
    if (at.storeId && missing.length) {
      for (const [id, values] of await this.latestPrices(missing, { purchasedAt: at.purchasedAt }, daysAfter)) {
        prices.set(id, values);
      }
    }
    return prices;
  }

  /** The chain's listings whose name starts with a receipt name the register cut short; none when the key is too short or too many listings start with it. */
  private async prefixCandidates(
    rawString: string,
    chainId: string,
    isLatinName = false,
  ): Promise<{ id: string; rawString: string }[]> {
    const key = isLatinName ? latinNameKey(rawString) : receiptMatchKey(rawString);
    if (key.length < PREFIX_MIN_KEY) {
      return [];
    }
    const normalized = sql`regexp_replace(translate(lower(${silverProducts.rawString}), ${isLatinName ? LATIN_NAME_FROM : KEY_FROM}, ${isLatinName ? LATIN_NAME_TO : KEY_TO}), '[^a-z0-9]', '', 'g')`;
    const candidates = await this.db
      .select({ id: silverProducts.id, rawString: silverProducts.rawString })
      .from(silverProducts)
      .where(and(eq(silverProducts.chainId, chainId), sql`${normalized} like ${`${key}%`}`))
      .limit(PREFIX_MAX_CANDIDATES + 1);
    return candidates.length > PREFIX_MAX_CANDIDATES ? [] : candidates;
  }

  /** The user's search on an unmatched line: the chain's listings in the catalog whose names hold every word. */
  private async searchCandidates(q: string, chainId: string): Promise<{ id: string; rawString: string }[]> {
    const words = q
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 2)
      .slice(0, 6);
    if (words.length === 0) {
      return [];
    }
    const haystack = sql`lower(${silverProducts.rawString} || ' ' || coalesce(${silverProducts.canonicalName}, '') || ' ' || ${goldProducts.canonicalName} || ' ' || coalesce(${goldProducts.canonicalNameEn}, ''))`;
    const rows = await this.db
      .selectDistinctOn([silverProducts.id], { id: silverProducts.id, rawString: silverProducts.rawString })
      .from(silverProducts)
      .innerJoin(silverProductsGoldProduct, eq(silverProductsGoldProduct.silverProductId, silverProducts.id))
      .innerJoin(goldProducts, eq(goldProducts.id, silverProductsGoldProduct.goldProductId))
      .where(and(eq(silverProducts.chainId, chainId), ...words.map((w) => sql`${haystack} like ${`%${w}%`}`)))
      .limit(SEARCH_MAX_SUGGESTIONS);
    return rows;
  }

  /** Suggestions for a line no listing's name starts with: the chain's listings sharing most of its words and numbers, most shared first. */
  private async similarCandidates(
    rawString: string,
    chainId: string,
    isLatinName = false,
  ): Promise<{ id: string; rawString: string }[]> {
    const tokens = nearMatchTokens(isLatinName ? latinNameText(rawString) : rawString);
    const stems = [...tokens.stems].filter((s) => s.length >= 3);
    if (stems.length < 2) {
      return [];
    }
    const normalized = sql`regexp_replace(translate(lower(${silverProducts.rawString}), ${isLatinName ? LATIN_NAME_FROM : KEY_FROM}, ${isLatinName ? LATIN_NAME_TO : KEY_TO}), '[^a-z0-9]', '', 'g')`;
    const stemHits = sql.join(
      stems.map((s) => sql`(${normalized} like ${`%${s}%`})::int`),
      sql` + `,
    );
    const numberHits = tokens.numbers.size
      ? sql.join(
          [...tokens.numbers].map((n) => sql`(${normalized} like ${`%${n}%`})::int`),
          sql` + `,
        )
      : sql`0`;
    return this.db
      .select({ id: silverProducts.id, rawString: silverProducts.rawString })
      .from(silverProducts)
      .where(
        and(eq(silverProducts.chainId, chainId), sql`(${stemHits}) >= ${Math.max(2, Math.ceil(stems.length / 2))}`),
      )
      .orderBy(sql`(${stemHits}) + (${numberHits}) desc`, silverProducts.rawString)
      .limit(SIMILAR_MAX_SUGGESTIONS);
  }

  /**
   * Each listing's price on its latest archived day up to the purchase (at
   * the receipt's store when known, else any store of the chain). With
   * daysAfter: every price it had in the window, which runs that many days
   * past the purchase.
   */
  private async latestPrices(
    silverIds: string[],
    at: { storeId?: string; purchasedAt: Date },
    daysAfter?: number,
  ): Promise<Map<string, number[]>> {
    if (silverIds.length === 0) {
      return new Map();
    }
    const DAY_MS = 24 * 60 * 60 * 1000;
    const since = new Date(at.purchasedAt.getTime() - PRICE_LOOKBACK_DAYS * DAY_MS);
    const end = new Date(at.purchasedAt.getTime() + (daysAfter ?? 0) * DAY_MS);
    const until = sql`${end.toISOString()}::timestamptz`;
    const from = sql`${since.toISOString()}::timestamptz`;
    const store = at.storeId ? sql`and st.id = ${at.storeId}` : sql``;
    // spans that overlap the window, expanded into the store's parsed days
    // (an archived day is midnight UTC, as price_observations.observed_on was)
    const rows = await this.db.execute<{ id: string; price: string }>(sql`
      with days as (
        select r.silver_product_id as id, pp.price, d.day,
               max(d.day) over (partition by r.silver_product_id) as last_day
        from raw_products r
        join prices pp on pp.raw_product_id = r.id
        join price_stores ps on ps.price_id = pp.id
        join stores st on st.store_no = ps.store_no ${store}
        join store_days d on d.store_no = ps.store_no and d.day between ps.first_seen and ps.last_seen
        where r.silver_product_id in ${silverIds}
          and ps.first_seen <= (${until} at time zone 'UTC')::date
          and ps.last_seen >= (${from} at time zone 'UTC')::date
          and (d.day::timestamp at time zone 'UTC') <= ${until}
          and (d.day::timestamp at time zone 'UTC') > ${from}
      )
      select distinct id, price from days where ${daysAfter ? sql`true` : sql`day = last_day`}
    `);
    // without a store, several stores can disagree on the same day: keep them all
    const prices = new Map<string, number[]>();
    for (const row of rows) {
      if (!row.id) continue;
      prices.set(row.id, [...(prices.get(row.id) ?? []), Number(row.price)]);
    }
    return prices;
  }

  /** Counting a receipt's products is best effort: the receipt stands without it. */
  private readonly onStatsFailed = (error: unknown): void => {
    this.logger.error('Product stats were not updated', error instanceof Error ? error.stack : String(error));
  };

  /**
   * Stats are kept incrementally, so a purchase can't be subtracted: the
   * products' counts start over and the user's ok receipts are replayed,
   * oldest first. The rows keep their mute and alerts. One no receipt holds
   * any more goes only if the receipt itself brought it (made since
   * `receiptAddedAt`, no alert set): an older one was followed by hand.
   * Run it in the transaction that changes the lines, so both or neither
   * happen.
   */
  private async rebuildStats(db: TStatsDb, userId: string, goldIds: string[], receiptAddedAt: Date, notFollowed?: ReadonlySet<string>): Promise<void> {
    // first, as it also locks the rows against another change of them
    await db
      .update(userProductStats)
      .set({ purchaseCount: 0, avgIntervalDays: null, lastPurchasedAt: null, avgPricePaid: null })
      .where(and(eq(userProductStats.userId, userId), inArray(userProductStats.goldProductId, goldIds)));
    const remaining = await db
      .select({ line: receiptLines, purchasedAt: receipts.purchasedAt })
      .from(receiptLines)
      .innerJoin(receipts, eq(receipts.id, receiptLines.receiptId))
      .where(
        and(
          eq(receipts.userId, userId),
          eq(receipts.parseStatus, ReceiptParseStatusEnum.Ok),
          eq(receipts.saved, true),
          inArray(receiptLines.goldProductId, goldIds),
        ),
      )
      .orderBy(asc(receipts.purchasedAt));
    for (const r of remaining) {
      await this.recomputeStats(
        db,
        userId,
        [{ ...toParsedLine(r.line), goldProductId: r.line.goldProductId as string }],
        r.purchasedAt,
        notFollowed,
      );
    }
    const held = new Set(remaining.map((r) => r.line.goldProductId));
    const gone = goldIds.filter((id) => !held.has(id));
    if (gone.length > 0) {
      await db
        .delete(userProductStats)
        .where(
          and(
            eq(userProductStats.userId, userId),
            inArray(userProductStats.goldProductId, gone),
            gte(userProductStats.createdAt, receiptAddedAt),
            eq(userProductStats.muted, false),
            eq(userProductStats.alertWeekly, false),
            isNull(userProductStats.alertTarget),
            isNull(userProductStats.alertChain),
            isNull(userProductStats.alertStore),
            isNull(userProductStats.availabilityAlert),
          ),
        );
    }
  }

  private async recomputeStats(
    db: TStatsDb,
    userId: string,
    lines: (IParsedReceiptLine & { goldProductId: string })[],
    purchasedAt: Date,
    notFollowed: ReadonlySet<string> = new Set(),
  ): Promise<void> {
    for (const line of lines) {
      // the average is per pack, also when single units were bought
      const packPrice = line.unitPrice * (line.packUnits ?? 1);
      const [existing] = await db
        .select()
        .from(userProductStats)
        .where(
          and(
            eq(userProductStats.userId, userId),
            eq(userProductStats.goldProductId, line.goldProductId),
          ),
        );

      if (!existing) {
        await db.insert(userProductStats).values({
          userId,
          goldProductId: line.goldProductId,
          purchaseCount: 1,
          lastPurchasedAt: purchasedAt,
          avgPricePaid: packPrice.toFixed(2),
          // on My products with its bell off, so regular scans don't pile up
          // notifications; an unticked one is off the list, and a heart
          // later follows it like any product, bell on
          muted: notFollowed.has(line.goldProductId),
          notify: notFollowed.has(line.goldProductId),
        });
        continue;
      }

      const priorCount = existing.purchaseCount;
      const newCount = priorCount + 1;

      let newAvgInterval = existing.avgIntervalDays;
      if (priorCount >= 1 && existing.lastPurchasedAt) {
        const intervalDays =
          (purchasedAt.getTime() - existing.lastPurchasedAt.getTime()) / (1000 * 60 * 60 * 24);
        const priorAvg = existing.avgIntervalDays ? Number(existing.avgIntervalDays) : null;
        const nextAvg =
          priorAvg === null ? intervalDays : (priorAvg * (priorCount - 1) + intervalDays) / priorCount;
        newAvgInterval = nextAvg.toFixed(2);
      }

      const priorAvgPrice = existing.avgPricePaid ? Number(existing.avgPricePaid) : null;
      const nextAvgPrice =
        priorAvgPrice === null
          ? packPrice
          : (priorAvgPrice * priorCount + packPrice) / newCount;

      await db
        .update(userProductStats)
        .set({
          purchaseCount: newCount,
          avgIntervalDays: newAvgInterval,
          lastPurchasedAt: purchasedAt,
          avgPricePaid: nextAvgPrice.toFixed(2),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(userProductStats.userId, userId),
            eq(userProductStats.goldProductId, line.goldProductId),
          ),
        );
    }
  }
}

function sum(values: number[]): number {
  return values.reduce((a, b) => a + b, 0);
}

/** Price matches first, then the closest price, listings without a price last. */
export function compareSuggestions(unitPrice: number) {
  return (a: IReceiptLineSuggestion, b: IReceiptLineSuggestion): number => {
    if (a.priceMatches !== b.priceMatches) return a.priceMatches ? -1 : 1;
    const da = a.latestPrice === undefined ? Infinity : Math.abs(a.latestPrice - unitPrice);
    const db = b.latestPrice === undefined ? Infinity : Math.abs(b.latestPrice - unitPrice);
    return da - db || a.rawString.localeCompare(b.rawString);
  };
}

function toParsedLine(row: typeof receiptLines.$inferSelect): IParsedReceiptLine {
  return {
    chainSku: row.chainSku ?? undefined,
    rawString: row.rawString,
    qty: Number(row.qty),
    unitPrice: Number(row.unitPrice),
    lineTotal: Number(row.lineTotal),
    vatClass: row.vatClass,
    packUnits: row.packUnits ?? undefined,
  };
}
