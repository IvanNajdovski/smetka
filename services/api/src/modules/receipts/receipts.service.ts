import { Inject, Injectable, UnprocessableEntityException } from '@nestjs/common';

import { ReceiptParseStatusEnum, VatClassEnum } from '@smetka/shared-types';
import type { TUploadReceiptInput } from '@smetka/validation';
import { and, eq } from 'drizzle-orm';

import { isUniqueViolation } from '../../common/utils/postgres-error.utils.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import {
  fiscalDevices,
  receiptLines,
  receipts,
  silverProducts,
  silverProductsGoldProduct,
  stores,
  userProductStats,
} from '../database/schema.js';
import {
  IParsedReceiptLine,
  ReceiptParseError,
  parseQrPayload,
  parseReceiptBody,
} from './receipt-parser.helpers.js';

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

// small absolute tolerance for OCR rounding noise, not a real accounting
// discrepancy — anything bigger is a genuine total_mismatch
const TOTAL_TOLERANCE = 0.02;

@Injectable()
export class ReceiptsService {
  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  async upload(userId: string, input: TUploadReceiptInput) {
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
    if (existing) {
      return existing;
    }

    const body = parseReceiptBody(input.ocrLines);

    // resolved via the fiscal device printed on the receipt (docs/receipt-
    // format.md's footer/QR serial) -> the store it's registered to; null
    // until that lookup succeeds, same as schema.ts's own comment on
    // receipts.storeId. Without a store, we also don't know the chain, so
    // every line below stays unmatched (goldProductId null) for this
    // receipt — acceptable: the receipt/lines still get stored, matching
    // can catch up later once the device is registered.
    const [device] = await this.db
      .select({ storeId: fiscalDevices.storeId, chainId: stores.chainId })
      .from(fiscalDevices)
      .innerJoin(stores, eq(stores.id, fiscalDevices.storeId))
      .where(eq(fiscalDevices.serial, qr.deviceSerial));

    const resolvedLines = await this.resolveLines(body.lines, device?.chainId, userId);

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
      const [inserted] = await tx
        .insert(receipts)
        .values({
          userId,
          storeId: device?.storeId,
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

    // best-effort — a stats-recompute failure shouldn't fail the upload
    // itself, the receipt/lines are already durably stored either way
    await this.recomputeStats(
      userId,
      resolvedLines.filter(
        (l): l is typeof l & { goldProductId: string } => l.goldProductId != null,
      ),
      receipt.purchasedAt,
    ).catch(() => undefined);

    return receipt;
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
