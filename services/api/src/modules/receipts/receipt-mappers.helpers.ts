import type {
  IReceipt,
  IReceiptLineWithProduct,
  IReceiptSummary,
  ReceiptParseStatusEnum,
  VatClassEnum,
} from '@smetka/shared-types';

/**
 * Drizzle row -> @smetka/shared-types DTO. `numeric` columns come back from
 * postgres-js as strings and timestamps as Date; the shared types promise
 * numbers and ISO strings, so every receipt route maps through here rather
 * than returning raw rows.
 */

export interface IReceiptRow {
  id: string;
  userId: string;
  storeId: string | null;
  deviceSerial: string;
  receiptNumber: string;
  purchasedAt: Date;
  total: string;
  vatTotal: string;
  parseStatus: ReceiptParseStatusEnum;
  saved?: boolean;
}

export interface IReceiptSummaryRow extends IReceiptRow {
  storeName: string | null;
  chainName: string | null;
  chainLogoUrl?: string | null;
  chainLogoOnDark?: boolean | null;
  lineCount: number | string;
  matchedCount: number | string;
}

export interface IReceiptLineRow {
  id: string;
  receiptId: string;
  chainSku: string | null;
  rawString: string;
  qty: string;
  unitPrice: string;
  lineTotal: string;
  listedPrice?: string | null;
  packUnits?: number | null;
  vatClass: VatClassEnum;
  goldProductId: string | null;
  productName: string | null;
  productNameEn?: string | null;
  productImageUrl?: string | null;
  categoryId?: string | null;
  categoryName?: string | null;
  categoryNameEn?: string | null;
  categoryNameSq?: string | null;
}

export function toReceipt(row: IReceiptRow): IReceipt {
  return {
    id: row.id,
    userId: row.userId,
    storeId: row.storeId ?? undefined,
    deviceSerial: row.deviceSerial,
    receiptNumber: row.receiptNumber,
    purchasedAt: row.purchasedAt.toISOString(),
    total: Number(row.total),
    vatTotal: Number(row.vatTotal),
    parseStatus: row.parseStatus,
    saved: row.saved ?? true,
  };
}

export function toReceiptSummary(row: IReceiptSummaryRow): IReceiptSummary {
  return {
    ...toReceipt(row),
    storeName: row.storeName ?? undefined,
    chainName: row.chainName ?? undefined,
    ...(row.chainLogoUrl ? { chainLogoUrl: row.chainLogoUrl } : {}),
    ...(row.chainLogoOnDark ? { chainLogoOnDark: true } : {}),
    lineCount: Number(row.lineCount),
    matchedCount: Number(row.matchedCount),
  };
}

export function toReceiptLine(row: IReceiptLineRow): IReceiptLineWithProduct {
  return {
    id: row.id,
    receiptId: row.receiptId,
    chainSku: row.chainSku ?? undefined,
    rawString: row.rawString,
    qty: Number(row.qty),
    unitPrice: Number(row.unitPrice),
    lineTotal: Number(row.lineTotal),
    ...(row.listedPrice != null ? { listedPrice: Number(row.listedPrice) } : {}),
    ...(row.packUnits ? { packUnits: row.packUnits } : {}),
    vatClass: row.vatClass,
    goldProductId: row.goldProductId ?? undefined,
    productName: row.productName ?? undefined,
    productNameEn: row.productNameEn ?? undefined,
    productImageUrl: row.productImageUrl ?? undefined,
    ...(row.categoryId && row.categoryName
      ? {
          category: {
            id: row.categoryId,
            name: row.categoryName,
            ...(row.categoryNameEn ? { nameEn: row.categoryNameEn } : {}),
            ...(row.categoryNameSq ? { nameSq: row.categoryNameSq } : {}),
          },
        }
      : {}),
  };
}
