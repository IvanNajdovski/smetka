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
  // the seller's 13-digit tax numbers ("ДАН.БРОЈ: 4030999361839", "ДДВ БРОЈ:
  // MK4430005100312"; a chain can print two different ones), without "MK"
  taxNumbers: string[];
  // the lines above the tax numbers: company, shop name and address, used to
  // find the store when the fiscal device isn't known yet
  headerLines: string[];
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
// KAM/Zegin: "0,574 x 55,00" or "2 x 109,00" alone above the item
const QTY_ONLY_RE = /^(\d+(?:[.,]\d+)?)\s*[xXхХ]\s*([\d.,]+)$/;
// Vero: "25768671   1 x 65,00" (an 8-digit code, leading zeros kept)
const DIGIT_SKU_RE = /^(\d{6,13})\s+(\d+(?:[.,]\d+)?)\s*[xXхХ]\s*([\d.,]+)$/;
// dm, when OCR splits the total off a wrapped name: "229,00 А"
const TOTAL_ONLY_RE = /^([\d.,]+)\s+([A-Za-zА-Яа-я])$/;
const SEPARATOR_RE = /^[-=_.\s]{5,}$/;
const HEADER_END_RE = /ДДВ\s*БРОЈ/;
const TAX_NUMBER_RE = /(?:ДАН|ДДВ)\.?\s*БРОЈ\s*:?\s*(?:MK|МК)?\s*(\d{13})/;
// receipt title and number above the seller's name ("ФИСКАЛНА СМЕТКА", "#0286")
const HEADER_NOISE_RE = /^(ФИСКАЛНА\s*СМЕТКА|#\s*\d+)$/;
const TOTAL_RE = /ВКУПЕН\s*ПРОМЕТ[^\d]*([\d.,]+)/;
// KAM can print the footer amounts a line below their labels: "ВКУПЕН ПРОМЕТ"
// alone, then "ВКУПНО ДДВ   2090,00" (the total), so take the next line's last amount
const TOTAL_LABEL_RE = /ВКУПЕН\s*ПРОМЕТ\s*$/;
const LAST_AMOUNT_RE = /(\d[\d.,]*[.,]\d{2})\s*$/;
// Vero prints "ДАТУМ 21-10-2026 ЧАС 18:42:38"
const DATE_RE = /ДАТУМ\s*(\d{2})-(\d{2})-(\d{4})\s+(?:ЧАС\s*)?(\d{2}):(\d{2}):(\d{2})/;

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
  J: 'Ј',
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

  // Item layouts seen on real receipts (2026-10-24):
  //   Spar   name wrapped over two lines, "<tail>  59,00 Б"; a quantity ends
  //          the first name line: "КРОФНИ СО ШЕЌЕР   2 x 25,00"
  //   KAM    "0,574 x 55,00" above "ЛИМОН  31,57 Б" (weighed), or the Spar way
  //   Zegin  "2 x 109,00" above "ПАК-СЛЕЕПИ АЦУА ЦАРЕ БАБИ  218,00 А"
  //   Vero   "25768671   1 x 65,00" (SKU) above "ШВЕПС ЗЕРО ТОНИК 1Л  65,00 А"
  //   dm     name over two lines; OCR may leave the total alone: "229,00 А"
  // Items start after the "ДДВ БРОЈ" header line; a pending quantity/SKU and
  // up to three name lines are collected until a line closes the item with
  // "<price> <VAT letter>". A separator line ends the item section.
  let inItems = !ocrLines.some((l) => HEADER_END_RE.test(normalizeMarkerText(l)));
  let done = false;
  let pending: { chainSku?: string; qty: number; unitPrice: number } | undefined;
  let names: string[] = [];
  let totalOnNextLine = false;

  for (const rawLine of ocrLines) {
    const line = rawLine.trim();
    const markerLine = normalizeMarkerText(line);

    if (totalOnNextLine && line) {
      totalOnNextLine = false;
      const amount = LAST_AMOUNT_RE.exec(line);
      if (amount) {
        total = parseMkNumber(amount[1]) ?? undefined;
        continue;
      }
    }
    if (TOTAL_LABEL_RE.test(markerLine)) {
      totalOnNextLine = true;
      done = true;
      continue;
    }
    const totalMatch = TOTAL_RE.exec(markerLine);
    if (totalMatch) {
      total = parseMkNumber(totalMatch[1]) ?? undefined;
      done = true;
      continue;
    }
    const dateMatch = DATE_RE.exec(markerLine);
    if (dateMatch) {
      const [dd, mm, yyyy, hh, min, ss] = dateMatch.slice(1).map(Number);
      // printed in Skopje local time, whatever zone the server runs in
      purchasedAt = zonedWallTimeToDate(yyyy, mm, dd, hh, min, ss);
      continue;
    }
    if (!inItems) {
      if (HEADER_END_RE.test(markerLine)) {
        inItems = true;
      }
      continue;
    }
    if (done || !line) {
      continue;
    }
    if (SEPARATOR_RE.test(line)) {
      if (lines.length > 0 || names.length > 0 || pending) {
        done = true;
      }
      continue;
    }

    const letterSku = CHAIN_SKU_RE.exec(line);
    const digitSku = letterSku ? null : DIGIT_SKU_RE.exec(line);
    const qtyOnly = letterSku || digitSku ? null : QTY_ONLY_RE.exec(line);
    if (letterSku || digitSku || qtyOnly) {
      const [qtyRaw, unitRaw] = letterSku
        ? [letterSku[3], letterSku[4]]
        : digitSku
          ? [digitSku[2], digitSku[3]]
          : [qtyOnly![1], qtyOnly![2]];
      const qty = parseMkNumber(qtyRaw);
      const unitPrice = parseMkNumber(unitRaw);
      if (qty !== null && unitPrice !== null) {
        const chainSku = letterSku ? `${letterSku[1]}${letterSku[2]}` : digitSku ? digitSku[1] : undefined;
        pending = { chainSku, qty, unitPrice };
      }
      continue;
    }

    const itemMatch = LINE_TOTAL_RE.exec(line) ?? TOTAL_ONLY_RE.exec(line);
    const isTotalOnly = !LINE_TOTAL_RE.test(line) && !!itemMatch;
    if (itemMatch) {
      const vatClass = normalizeVatLetter(isTotalOnly ? itemMatch[2] : itemMatch[3]);
      const lineTotal = parseMkNumber(isTotalOnly ? itemMatch[1] : itemMatch[2]);
      if (vatClass && lineTotal !== null) {
        const nameParts = isTotalOnly ? names : [...names, itemMatch[1].trim()];
        const rawString = nameParts.join(' ').replace(/\s+/g, ' ').trim();
        if (rawString) {
          lines.push({
            ...(pending?.chainSku ? { chainSku: pending.chainSku } : {}),
            rawString,
            qty: pending?.qty ?? 1,
            unitPrice: pending?.unitPrice ?? lineTotal,
            lineTotal,
            vatClass,
          });
        }
        pending = undefined;
        names = [];
        continue;
      }
    }

    // a name line; a quantity may end it ("КРОФНИ СО ШЕЌЕР   2 x 25,00")
    if (/[A-Za-zА-Яа-яЃЌЉЊЏЅЈѓќљњџѕј]/.test(line) && !line.includes(':')) {
      const tail = QTY_TAIL_RE.exec(line);
      const qty = tail ? parseMkNumber(tail[2]) : null;
      const unitPrice = tail ? parseMkNumber(tail[3]) : null;
      if (tail && qty !== null && unitPrice !== null) {
        pending = { ...pending, qty, unitPrice };
        names.push(tail[1].trim());
      } else {
        names.push(line);
      }
      names = names.slice(-3);
    }
  }

  return { lines, total, purchasedAt, ...parseReceiptHeader(ocrLines) };
}

/** The seller's tax numbers and the header lines above them (company, shop, address). */
export function parseReceiptHeader(ocrLines: string[]): { taxNumbers: string[]; headerLines: string[] } {
  const taxNumbers: string[] = [];
  const headerLines: string[] = [];
  let inHeader = true;
  for (const raw of ocrLines) {
    const line = raw.trim();
    const marker = normalizeMarkerText(line);
    const tax = TAX_NUMBER_RE.exec(marker);
    if (tax) {
      if (!taxNumbers.includes(tax[1])) taxNumbers.push(tax[1]);
      inHeader = false;
      continue;
    }
    if (HEADER_END_RE.test(marker)) break;
    if (inHeader && line && !HEADER_NOISE_RE.test(marker)) headerLines.push(line);
  }
  return { taxNumbers, headerLines };
}
