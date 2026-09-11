import { VatClassEnum } from '@smetka/shared-types';

/**
 * Parses the two inputs the mobile app sends after on-device QR-scan + OCR
 * (see docs/receipt-format.md) into structured data. Deliberately the ONLY
 * place this parsing logic lives — see receipt.ts (packages/validation)
 * for why it isn't duplicated on the client.
 *
 * NOT YET VERIFIED against a real scanned receipt/QR payload — built
 * strictly from docs/receipt-format.md's written description (one
 * illustrative item-line example, prose for the footer/QR shape), the same
 * way services/ingest's parsers started, but none of those ever shipped
 * without checking a real sample first. Before trusting this in production,
 * run it against an actual photographed receipt and QR scan and fix
 * whatever doesn't match — flagging this explicitly rather than presenting
 * it as verified, unlike everything else in this codebase.
 */

export class ReceiptParseError extends Error {}

export interface IParsedQrPayload {
  deviceSerial: string;
  receiptNumber: string;
}

export interface IParsedReceiptLine {
  chainSku?: string;
  rawString: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
  vatClass: VatClassEnum;
}

export interface IParsedReceiptBody {
  lines: IParsedReceiptLine[];
  total?: number;
  purchasedAt?: Date;
}

// Macedonian-style decimal comma ("79,00"), same convention as every MK
// chain's price-list data except the ceni.zur.mk platform (services/ingest
// found that exception the hard way — see its own CLAUDE.md) — receipts are
// printed by the same fiscal-device ecosystem the price lists come from, so
// comma-as-decimal is the reasonable default here too, not yet confirmed
// against a real receipt.
function parseMkNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(/\./g, '').replace(',', '.');
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

const CHAIN_SKU_RE = /^([A-Za-zА-Яа-я])(\d{7})\s+([\d.,]+)\s*[xXхХ]\s*([\d.,]+)\s*$/;
const LINE_TOTAL_RE = /^(.+?)\s+([\d.,]+)\s+([A-ZА-Я])\s*$/;
const TOTAL_RE = /ВКУПЕН\s+ПРОМЕТ[^\d]*([\d.,]+)/i;
const DATE_RE = /ДАТУМ\s+(\d{2})-(\d{2})-(\d{4})\s+(\d{2}):(\d{2}):(\d{2})/i;

const VAT_CLASS_VALUES = new Set(Object.values(VatClassEnum) as string[]);

function isVatClass(letter: string): letter is VatClassEnum {
  return VAT_CLASS_VALUES.has(letter);
}

/**
 * bytes, not a decoded UTF-8 string — docs/receipt-format.md is explicit
 * that the payload has trailing non-UTF8 bytes after the printable prefix,
 * so decoding the whole buffer as UTF-8 could throw. latin1 maps every
 * byte 1:1 to a char and never throws, which is all the leading
 * ASCII "AC{serial}AC{serial}AC{receiptNo}" prefix needs.
 */
export function parseQrPayload(bytes: Buffer): IParsedQrPayload {
  const text = bytes.toString('latin1');
  const match = /^AC(\d+)AC(\d+)AC([A-Za-z0-9]+)/.exec(text);
  if (!match) {
    throw new ReceiptParseError('Unrecognized QR payload');
  }
  const [, serialA, serialB, receiptNumber] = match;
  if (serialA !== serialB) {
    throw new ReceiptParseError('QR payload serial mismatch');
  }
  return { deviceSerial: `AC${serialA}`, receiptNumber };
}

/**
 * Two-line-per-item body (docs/receipt-format.md):
 *   J6301170                 1 x 79,00
 *   SAPUN ZA PRAVEWE BAL        79,00 A
 * A line pair that doesn't match either regex is skipped rather than
 * aborting the whole parse — a single OCR misread shouldn't lose every
 * other line on the receipt; the caller decides parseStatus from how much
 * came through (see receipts.service.ts).
 */
export function parseReceiptBody(ocrLines: string[]): IParsedReceiptBody {
  const lines: IParsedReceiptLine[] = [];
  let total: number | undefined;
  let purchasedAt: Date | undefined;

  for (let i = 0; i < ocrLines.length; i++) {
    const line = ocrLines[i];

    const totalMatch = TOTAL_RE.exec(line);
    if (totalMatch) {
      total = parseMkNumber(totalMatch[1]) ?? undefined;
      continue;
    }

    const dateMatch = DATE_RE.exec(line);
    if (dateMatch) {
      const [, dd, mm, yyyy, hh, min, ss] = dateMatch;
      purchasedAt = new Date(`${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}`);
      continue;
    }

    const skuMatch = CHAIN_SKU_RE.exec(line);
    const nextLine = ocrLines[i + 1];
    if (skuMatch && nextLine) {
      const totalMatch2 = LINE_TOTAL_RE.exec(nextLine);
      if (totalMatch2) {
        const [, letter, digits, qtyRaw, unitPriceRaw] = skuMatch;
        const [, rawString, lineTotalRaw, vatLetter] = totalMatch2;
        const qty = parseMkNumber(qtyRaw);
        const unitPrice = parseMkNumber(unitPriceRaw);
        const lineTotal = parseMkNumber(lineTotalRaw);
        if (qty !== null && unitPrice !== null && lineTotal !== null && isVatClass(vatLetter)) {
          lines.push({
            chainSku: `${letter}${digits}`,
            rawString: rawString.trim(),
            qty,
            unitPrice,
            lineTotal,
            vatClass: vatLetter,
          });
          i++; // consumed the paired line too
        }
      }
    }
  }

  return { lines, total, purchasedAt };
}
