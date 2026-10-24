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
// the VAT letter is matched loosely (any letter) and then normalized —
// see normalizeVatLetter
const LINE_TOTAL_RE = /^(.+?)\s+([\d.,]+)\s+([A-Za-zА-Яа-я])\s*$/;
// matched against normalizeMarkerText(line), so only Cyrillic forms are
// needed here; \s* because OCR often drops or doubles the space
// Spar: "<name start>   2 x 25,00" (quantity and unit price after the name)
const QTY_TAIL_RE = /^(.*?\S)\s+(\d+(?:[.,]\d+)?)\s*[xXхХ]\s*([\d.,]+)\s*$/;
const TOTAL_RE = /ВКУПЕН\s*ПРОМЕТ[^\d]*([\d.,]+)/;
const DATE_RE = /ДАТУМ\s*(\d{2})-(\d{2})-(\d{4})\s+(\d{2}):(\d{2}):(\d{2})/;

/**
 * Latin -> Cyrillic look-alikes, applied (after uppercasing) only to the
 * copy of a line used for MARKER matching (ВКУПЕН ПРОМЕТ, ДАТУМ) — never
 * to rawString. The mobile app's OCR (Google ML Kit) has a Latin-only
 * model, so it reads Cyrillic as the nearest Latin shapes: "ВКУПЕН
 * ПРОМЕТ" typically comes back as "BKYNEH NPOMET" or a Latin/Cyrillic mix.
 * A/B/E/K/M/H/O/P/C/T/X/Y are the standard homoglyph pairs (identical
 * uppercase shapes). Three are OCR-specific, not homoglyphs:
 * - N -> П: П has no Latin twin; a Latin-only model's closest uppercase
 *   is N (and lowercase n, which uppercasing folds into N).
 * - D -> Д: Д has no Latin twin either; D is the nearest uppercase shape
 *   and is how a transliterating reader would spell it ("DATYM").
 * - U -> У: У is often read as Y, sometimes as U.
 * None of these letters need to survive in the markers' Latin form, so
 * mapping them can't break a match. Unverified against real ML Kit output.
 */
const MARKER_HOMOGLYPHS: Record<string, string> = {
  A: 'А',
  B: 'В',
  E: 'Е',
  K: 'К',
  M: 'М',
  H: 'Н',
  O: 'О',
  P: 'Р',
  C: 'С',
  T: 'Т',
  X: 'Х',
  Y: 'У',
  U: 'У',
  N: 'П',
  D: 'Д',
};

export function normalizeMarkerText(line: string): string {
  return Array.from(line.toUpperCase(), (char) => MARKER_HOMOGLYPHS[char] ?? char).join('');
}

/**
 * The printed VAT letter -> VatClassEnum, tolerating OCR look-alikes.
 * VatClassEnum.Standard is a LATIN "A"; Б/В/Г are Cyrillic. Mapped:
 * - Cyrillic А/а and Latin a -> Latin A (18%)
 * - Latin B -> Cyrillic В (10%) — identical shape, the most likely thing a
 *   Latin-only OCR returns for В; Cyrillic в -> В
 * - Cyrillic б -> Б, г -> Г (case only)
 * Deliberately NOT mapped, for lack of evidence about what ML Kit returns:
 * Б (could plausibly come back as "6" or "b") and Г (maybe "r" or "T").
 * Guessing wrong there would silently assign the wrong VAT rate, so those
 * lines are still dropped until a real receipt shows the actual misreads.
 * Lowercase Latin b is not mapped to В for the same reason (it looks more
 * like Б).
 */
const VAT_LETTER_ALIASES: Record<string, VatClassEnum> = {
  A: VatClassEnum.Standard,
  a: VatClassEnum.Standard,
  А: VatClassEnum.Standard,
  а: VatClassEnum.Standard,
  B: VatClassEnum.Reduced10,
  В: VatClassEnum.Reduced10,
  в: VatClassEnum.Reduced10,
  Б: VatClassEnum.Reduced5,
  б: VatClassEnum.Reduced5,
  Г: VatClassEnum.Zero,
  г: VatClassEnum.Zero,
};

export function normalizeVatLetter(letter: string): VatClassEnum | undefined {
  return VAT_LETTER_ALIASES[letter];
}

/** Fiscal receipts print local Macedonian time with no zone marker. */
export const RECEIPT_TIME_ZONE = 'Europe/Skopje';

// timeZone's UTC offset at a given instant, in ms (local minus UTC)
function timeZoneOffsetMs(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instant));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/**
 * A wall-clock time in `timeZone` -> the real instant, DST-aware, using only
 * Intl (no tz library). Guess the offset at the wall time read as UTC, then
 * re-check it at the resulting instant (they differ only near a DST switch).
 * A nonexistent spring-forward time (02:30 on the last Sunday of March)
 * resolves forward by an hour; an ambiguous fall-back time (02:30 on the
 * last Sunday of October) resolves to the later, winter-time instant.
 */
export function zonedWallTimeToDate(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string = RECEIPT_TIME_ZONE,
): Date {
  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  const firstOffset = timeZoneOffsetMs(wallAsUtc, timeZone);
  const secondOffset = timeZoneOffsetMs(wallAsUtc - firstOffset, timeZone);
  return new Date(wallAsUtc - secondOffset);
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
  let lastConsumed = -1; // last line index already used by an item

  for (let i = 0; i < ocrLines.length; i++) {
    const line = ocrLines[i];

    const markerLine = normalizeMarkerText(line);

    const totalMatch = TOTAL_RE.exec(markerLine);
    if (totalMatch) {
      total = parseMkNumber(totalMatch[1]) ?? undefined;
      continue;
    }

    const dateMatch = DATE_RE.exec(markerLine);
    if (dateMatch) {
      const [dd, mm, yyyy, hh, min, ss] = dateMatch.slice(1).map(Number);
      // printed in Skopje local time, whatever zone the server runs in
      purchasedAt = zonedWallTimeToDate(yyyy, mm, dd, hh, min, ss);
      continue;
    }

    const skuMatch = CHAIN_SKU_RE.exec(line);
    const nextLine = ocrLines[i + 1];
    // Spar's receipts (real one, 2026-10-24) print no SKU/quantity line:
    // the item name, wrapped over two lines, then "<name tail>  59,00 Б".
    // One unit; the line before is part of the name unless it is a header
    // ("ДДВ БРОЈ: ..."), a separator or an earlier item's total line.
    if (!skuMatch) {
      const itemMatch = LINE_TOTAL_RE.exec(line);
      const vatClass = itemMatch ? normalizeVatLetter(itemMatch[3]) : undefined;
      const lineTotal = itemMatch ? parseMkNumber(itemMatch[2]) : null;
      if (itemMatch && vatClass && lineTotal !== null) {
        let prev = i - 1 > lastConsumed ? ocrLines[i - 1]?.trim() : undefined;
        const prevIsName =
          !!prev && /[A-Za-zА-Яа-я]/.test(prev) && !prev.includes(':') && !/^[-=_\s]+$/.test(prev) &&
          !LINE_TOTAL_RE.test(prev) && !CHAIN_SKU_RE.test(prev);
        // a quantity ends the name's first line: "КРОФНИ СО ШЕЌЕР   2 x 25,00"
        let qty = 1;
        let unitPrice = lineTotal;
        const qtyMatch = prevIsName && prev ? QTY_TAIL_RE.exec(prev) : null;
        if (qtyMatch) {
          const q = parseMkNumber(qtyMatch[2]);
          const u = parseMkNumber(qtyMatch[3]);
          if (q !== null && u !== null) {
            prev = qtyMatch[1].trim();
            qty = q;
            unitPrice = u;
          }
        }
        lines.push({
          rawString: (prevIsName ? `${prev} ${itemMatch[1].trim()}` : itemMatch[1].trim()).replace(/\s+/g, ' '),
          qty,
          unitPrice,
          lineTotal,
          vatClass,
        });
        lastConsumed = i;
        continue;
      }
    }
    if (skuMatch && nextLine) {
      const totalMatch2 = LINE_TOTAL_RE.exec(nextLine);
      if (totalMatch2) {
        const [, letter, digits, qtyRaw, unitPriceRaw] = skuMatch;
        const [, rawString, lineTotalRaw, vatLetter] = totalMatch2;
        const qty = parseMkNumber(qtyRaw);
        const unitPrice = parseMkNumber(unitPriceRaw);
        const lineTotal = parseMkNumber(lineTotalRaw);
        const vatClass = normalizeVatLetter(vatLetter);
        if (qty !== null && unitPrice !== null && lineTotal !== null && vatClass) {
          lines.push({
            chainSku: `${letter}${digits}`,
            rawString: rawString.trim(),
            qty,
            unitPrice,
            lineTotal,
            vatClass,
          });
          i++; // consumed the paired line too
          lastConsumed = i;
        }
      }
    }
  }

  return { lines, total, purchasedAt };
}
