import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { ReceiptParseStatusEnum, VatClassEnum } from '@smetka/shared-types';
import type {
  IReceipt,
  IReceiptLineSuggestion,
  IReceiptLineWithProduct,
  IReceiptPage,
  IReceiptWithLines,
  ISpendingSummary,
} from '@smetka/shared-types';
import type { TListReceiptsQuery, TMatchReceiptLineInput, TUploadReceiptInput } from '@smetka/validation';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';

import { isUniqueViolation } from '../../common/utils/postgres-error.utils.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import {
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
  RECEIPT_TIME_ZONE,
  ReceiptParseError,
  parseQrPayload,
  parseReceiptBody,
} from './receipt-parser.helpers.js';
import { toReceipt, toReceiptLine, toReceiptSummary } from './receipt-mappers.helpers.js';
import { abbrevLeftover, abbrevShortlistWord, abbrevTokens } from './receipt-abbrev-match.helpers.js';
import { KEY_FROM, KEY_TO, receiptMatchKey } from './receipt-match-key.helpers.js';
import { isContainedMatch, isNearMatch, nearMatchTokens, shortlistStem } from './receipt-near-match.helpers.js';
import { matchStoreByAddress } from './receipt-store-match.helpers.js';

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
// receipt-longer-than-listing match (matchByContainedAndPrice): how many
// listings the SQL shortlist may return before the word check
const CONTAINED_MAX_CANDIDATES = 200;
// abbreviated-name match (matchByAbbreviationAndPrice): the SQL shortlist cap
// (a brand plus the size; dm's Babylove 100g line alone is ~15 listings)
const ABBREV_MAX_CANDIDATES = 300;
const SPENDING_MONTHS = 12;
const SPENDING_TOP_PRODUCTS = 10;

@Injectable()
export class ReceiptsService {
  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  async upload(userId: string, input: TUploadReceiptInput): Promise<IReceipt> {
    let qr;
    try {
      qr = parseQrPayload(Buffer.from(input.qrPayloadBase64, 'base64'));
    } catch (error) {
      if (error instanceof ReceiptParseError) {
        throw new UnprocessableEntityException(error.message);
      }
      throw error;
    }

    // idempotent re-upload: same physical receipt scanned twice just
    // returns what's already stored, rather than erroring or duplicating —
    // (deviceSerial, receiptNumber) is the schema's own dedup key
    const [existing] = await this.db
      .select()
      .from(receipts)
      .where(
        and(
          eq(receipts.deviceSerial, qr.deviceSerial),
          eq(receipts.receiptNumber, qr.receiptNumber),
        ),
      );
    // a receipt is one physical piece of paper — if another account already
    // uploaded it, don't hand this user someone else's row (the dedup key
    // is global, not per-user)
    if (existing && existing.userId !== userId) {
      throw new ConflictException('This receipt was already added by another account');
    }
    if (existing && existing.parseStatus === ReceiptParseStatusEnum.Ok) {
      return toReceipt(existing);
    }
    // existing but not ok (total_mismatch / manual): this upload is the
    // retake the app asks for, so it replaces the earlier bad parse below
    // instead of being swallowed by the dedup check

    const body = parseReceiptBody(input.ocrLines);

    // the store and chain: from the fiscal device in the QR when we know it,
    // else the chain from the printed tax number and the store from the
    // header address. Without a chain every line stays unmatched; the
    // receipt and lines are still stored.
    const device = await this.resolveStore(qr.deviceSerial, body.taxNumbers, body.headerLines);

    const resolvedLines = await this.resolveLines(body.lines, device?.chainId, userId, {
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
      if (existing) {
        await tx.delete(receiptLines).where(eq(receiptLines.receiptId, existing.id));
        await tx.delete(receipts).where(eq(receipts.id, existing.id));
      }

      const [inserted] = await tx
        .insert(receipts)
        .values({
          userId,
          storeId: device?.storeId,
          chainId: device?.chainId,
          deviceSerial: qr.deviceSerial,
          receiptNumber: qr.receiptNumber,
          purchasedAt: body.purchasedAt ?? new Date(),
          total: total.toFixed(2),
          vatTotal: vatTotal.toFixed(2),
          parseStatus,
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
            vatClass: line.vatClass,
            goldProductId: line.goldProductId,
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
    if (parseStatus === ReceiptParseStatusEnum.Ok) {
      await this.recomputeStats(
        userId,
        resolvedLines.filter(
          (l): l is typeof l & { goldProductId: string } => l.goldProductId != null,
        ),
        receipt.purchasedAt,
      ).catch(() => undefined);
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
      .where(eq(receipts.userId, userId))
      .orderBy(desc(receipts.purchasedAt), desc(receipts.createdAt))
      .limit(query.limit + 1)
      .offset(query.offset);

    return {
      items: rows.slice(0, query.limit).map(toReceiptSummary),
      limit: query.limit,
      offset: query.offset,
      hasMore: rows.length > query.limit,
    };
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
        vatClass: receiptLines.vatClass,
        goldProductId: receiptLines.goldProductId,
        productName: goldProducts.canonicalName,
      })
      .from(receiptLines)
      .leftJoin(goldProducts, eq(goldProducts.id, receiptLines.goldProductId))
      .where(eq(receiptLines.receiptId, receiptId));

    return { ...toReceiptSummary(row), lines: lines.map(toReceiptLine) };
  }

  /**
   * Listings an unmatched line could be: the register cut its name short and
   * several of the chain's listings start with it (flavours, colours,
   * sizes at one price). Closest price first, so the user's pick is usually
   * the top row.
   */
  async lineSuggestions(userId: string, receiptId: string, lineId: string): Promise<IReceiptLineSuggestion[]> {
    const { receipt, line } = await this.ownedLine(userId, receiptId, lineId);
    if (!receipt.chainId) {
      return [];
    }
    const at = { storeId: receipt.storeId ?? undefined, purchasedAt: receipt.purchasedAt };
    const candidates = await this.prefixCandidates(line.rawString, receipt.chainId);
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
          goldProductId: g?.goldProductId ?? undefined,
          latestPrice,
          priceMatches: latestPrice === unitPrice,
        };
      })
      .sort(compareSuggestions(unitPrice));
  }

  /**
   * The user's pick from a line's suggestions. The line gets that listing's
   * gold product, and the chain's code printed on the receipt is written
   * onto the listing, so the next receipt with it matches by code.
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
      .select({ goldProductId: silverProductsGoldProduct.goldProductId, name: goldProducts.canonicalName })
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

    const wasUnmatched = line.goldProductId == null;
    await this.db
      .update(receiptLines)
      .set({ goldProductId: link.goldProductId })
      .where(eq(receiptLines.id, line.id));

    // a line that was unmatched never reached the stats; count it now (a
    // re-pick of an already matched line would count it twice)
    if (wasUnmatched && receipt.parseStatus === ReceiptParseStatusEnum.Ok) {
      await this.recomputeStats(
        userId,
        [{ ...toParsedLine(line), goldProductId: link.goldProductId }],
        receipt.purchasedAt,
      ).catch(() => undefined);
    }

    return toReceiptLine({ ...line, goldProductId: link.goldProductId, productName: link.name });
  }

  /**
   * The receipt's store and chain. A known fiscal device gives both. Else the
   * printed tax number gives the chain (when it names exactly one) and the
   * header address the store; a store found that way is remembered for the
   * device, so the next receipt from that till resolves directly.
   */
  private async resolveStore(
    deviceSerial: string,
    taxNumbers: string[],
    headerLines: string[],
  ): Promise<{ storeId?: string; chainId: string } | undefined> {
    const [device] = await this.db
      .select({ storeId: fiscalDevices.storeId, chainId: stores.chainId })
      .from(fiscalDevices)
      .innerJoin(stores, eq(stores.id, fiscalDevices.storeId))
      .where(eq(fiscalDevices.serial, deviceSerial));
    if (device) return device;
    if (taxNumbers.length === 0) return undefined;

    const chainRows = await this.db
      .select({ chainId: chainTaxNumbers.chainId })
      .from(chainTaxNumbers)
      .where(inArray(chainTaxNumbers.taxNumber, taxNumbers));
    const chainIds = [...new Set(chainRows.map((r) => r.chainId))];
    if (chainIds.length !== 1) return undefined;
    const chainId = chainIds[0];

    const chainStores = await this.db
      .select({ id: stores.id, address: stores.address, name: stores.name })
      .from(stores)
      .where(eq(stores.chainId, chainId));
    const storeId = matchStoreByAddress(headerLines, chainStores);
    if (storeId) {
      await this.db.insert(fiscalDevices).values({ serial: deviceSerial, storeId }).onConflictDoNothing();
    }
    return { storeId, chainId };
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
    const topProducts = await this.db
      .select({
        goldProductId: receiptLines.goldProductId,
        name,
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

    return {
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
      })),
    };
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
      storeName: stores.name,
      chainName: chains.name,
      lineCount: sql<number>`(select count(*)::int from ${receiptLines} where ${receiptLines.receiptId} = ${receipts.id})`,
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
  ): Promise<(IParsedReceiptLine & { goldProductId?: string })[]> {
    if (!chainId) {
      return lines.map((line) => ({ ...line }));
    }

    const resolved: (IParsedReceiptLine & { goldProductId?: string })[] = [];
    for (const line of lines) {
      let silverProductId: string | undefined;

      if (line.chainSku) {
        const [bySku] = await this.db
          .select({ id: silverProducts.id })
          .from(silverProducts)
          .where(
            and(eq(silverProducts.chainId, chainId), eq(silverProducts.chainSku, line.chainSku)),
          );
        if (bySku) {
          silverProductId = bySku.id;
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
          }
        }
      }

      if (!silverProductId) {
        // a name the register cut short (Vero prints ~20 characters: "ВИНО
        // СТОБИ АНТИГОНА" = white, rosé or red): listings starting with it,
        // narrowed to the ones priced at what the receipt shows on the
        // receipt date; used only when exactly one is left
        silverProductId = await this.matchByPrefixAndPrice(line, chainId, at);
      }

      if (!silverProductId) {
        // the receipt adds a size or a word the price list leaves out (KAM:
        // "... ОБЕСКОСТЕНА ФИЛЕТА" vs "... ОБЕСКОСТЕНА"); kept only when the
        // archived price equals the receipt's and exactly one listing is left
        silverProductId = await this.matchByContainedAndPrice(line, chainId, at);
      }

      if (!silverProductId) {
        // an abbreviated name (dm: "БЕБИЛОВЕ ПАУЧ ПРА/БАН/ЈАБ 100Г" for
        // "... ПРАСКА БАНАНА И ЈАБОЛКА 100Г"): word starts in order, same
        // numbers, the receipt's price, fewest leftover words, one gold product
        silverProductId = await this.matchByAbbreviationAndPrice(line, chainId, at);
      }

      let goldProductId: string | undefined;
      if (silverProductId) {
        const [link] = await this.db
          .select({ goldProductId: silverProductsGoldProduct.goldProductId })
          .from(silverProductsGoldProduct)
          .where(eq(silverProductsGoldProduct.silverProductId, silverProductId));
        goldProductId = link?.goldProductId;
      }

      resolved.push({ ...line, goldProductId });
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
  ): Promise<Map<string, number[]>> {
    const prices = await this.latestPrices(silverIds, at);
    const missing = silverIds.filter((id) => !prices.has(id));
    if (at.storeId && missing.length) {
      for (const [id, values] of await this.latestPrices(missing, { purchasedAt: at.purchasedAt })) {
        prices.set(id, values);
      }
    }
    return prices;
  }

  /** The chain's listings whose name starts with a receipt name the register cut short; none when the key is too short or too many listings start with it. */
  private async prefixCandidates(
    rawString: string,
    chainId: string,
  ): Promise<{ id: string; rawString: string }[]> {
    const key = receiptMatchKey(rawString);
    if (key.length < PREFIX_MIN_KEY) {
      return [];
    }
    const normalized = sql`regexp_replace(translate(lower(${silverProducts.rawString}), ${KEY_FROM}, ${KEY_TO}), '[^a-z0-9]', '', 'g')`;
    const candidates = await this.db
      .select({ id: silverProducts.id, rawString: silverProducts.rawString })
      .from(silverProducts)
      .where(and(eq(silverProducts.chainId, chainId), sql`${normalized} like ${`${key}%`}`))
      .limit(PREFIX_MAX_CANDIDATES + 1);
    return candidates.length > PREFIX_MAX_CANDIDATES ? [] : candidates;
  }

  /** Each listing's price on its latest archived day up to the purchase (at the receipt's store when known, else any store of the chain). */
  private async latestPrices(
    silverIds: string[],
    at: { storeId?: string; purchasedAt: Date },
  ): Promise<Map<string, number[]>> {
    if (silverIds.length === 0) {
      return new Map();
    }
    const since = new Date(at.purchasedAt.getTime() - PRICE_LOOKBACK_DAYS * 24 * 60 * 60 * 1000);
    const until = sql`${at.purchasedAt.toISOString()}::timestamptz`;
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
      select distinct id, price from days where day = last_day
    `);
    // without a store, several stores can disagree on the same day: keep them all
    const prices = new Map<string, number[]>();
    for (const row of rows) {
      if (!row.id) continue;
      prices.set(row.id, [...(prices.get(row.id) ?? []), Number(row.price)]);
    }
    return prices;
  }

  private async recomputeStats(
    userId: string,
    lines: (IParsedReceiptLine & { goldProductId: string })[],
    purchasedAt: Date,
  ): Promise<void> {
    for (const line of lines) {
      const [existing] = await this.db
        .select()
        .from(userProductStats)
        .where(
          and(
            eq(userProductStats.userId, userId),
            eq(userProductStats.goldProductId, line.goldProductId),
          ),
        );

      if (!existing) {
        await this.db.insert(userProductStats).values({
          userId,
          goldProductId: line.goldProductId,
          purchaseCount: 1,
          lastPurchasedAt: purchasedAt,
          avgPricePaid: line.unitPrice.toFixed(2),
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
          ? line.unitPrice
          : (priorAvgPrice * priorCount + line.unitPrice) / newCount;

      await this.db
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
  };
}
