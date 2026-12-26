import { VatClassEnum } from '@smetka/shared-types';

import { closestTaxNumber, plausibleReceiptDate, repairZeroMisreads } from './receipt-ocr-repair.helpers.js';
import { rejoinShiftedNames } from './receipt-shifted-names.helpers.js';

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
  /** missing when the scanner lost the counter's bytes */
  receiptNumber?: string;
  /** everything after the ASCII prefix, for printedReceiptNumber */
  counterTail: Buffer;
}

export interface IParsedReceiptLine {
  /** qty and unitPrice are single units of a pack with this many (set by the matching) */
  packUnits?: number;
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

const CHAIN_SKU_RE = /^([A-Za-zА-Яа-я])(\d{7})\s+([\d.,]+)\s*[xXхХ]{1,2}\s*([\d.,]+)\s*$/;
// the VAT letter is matched loosely (any letter) and then normalized —
// see normalizeVatLetter
const LINE_TOTAL_RE = /^(.+?)\s+([\d.,]+)\s+([A-Za-zА-Яа-я])\s*$/;
// Tesseract reads the VAT letter as a digit (Б -> 6/5/8, А -> 4): only taken
// after a price with two decimals, so a size like "1.5 6" isn't a line total
const LINE_TOTAL_DIGIT_RE = /^(.+?)\s+(\d[\d.]*,\d{2})\s+([4568§])\s*$/;
// matched against normalizeMarkerText(line), so only Cyrillic forms are
// needed here; \s* because OCR often drops or doubles the space
// Spar: "<name start>   2 x 25,00" (quantity and unit price after the name)
const QTY_TAIL_RE = /^(.*?\S)\s+(\d+(?:[.,]\d+)?)\s*[xXхХ]{1,2}\s*([\d.,]+)\s*$/;
// KAM/Zegin: "0,574 x 55,00" or "2 x 109,00" alone above the item
const QTY_ONLY_RE = /^(\d+(?:[.,]\d+)?)\s*[xXхХ]{1,2}\s*([\d.,]+)$/;
// Vero: "25768671   1 x 65,00" (an 8-digit code, leading zeros kept)
const DIGIT_SKU_RE = /^(\d{6,13})\s+(\d+(?:[.,]\d+)?)\s*[xXхХ]{1,2}\s*([\d.,]+)$/;
// dm, when OCR splits the total off a wrapped name: "229,00 А"
const TOTAL_ONLY_RE = /^([\d.,]+)\s+([A-Za-zА-Яа-я])$/;
// two printed items OCR joined into one row (website scans): a name, its
// "<price> <VAT letter>", then the next item's name ("ВЦ САПУН ... 45 52,08 д
// ВЦ САПЧН 3A ..."); split after the VAT letter
const MERGED_ITEMS_RE = /^(.*[A-Za-zА-Яа-я]{2}.*?\s\d[\d.]*,\d{2}\s+[A-Za-zА-Яа-я4568])\s+(.*[A-Za-zА-Яа-я]{3}.*)$/;
const TOTAL_ONLY_DIGIT_RE = /^(\d[\d.]*,\d{2})\s+([4568§])$/;
// the footer's VAT summary ("ПРОМЕТ ОД МАКЕДОНСКИ ПР.", "ВКУПНО ДДВ"): OCR
// often drops the dashed separator above it, so these words end the items
const FOOTER_START_RE = /ПРОМЕТ|ВКУПНО|ДДВ\s*[АБВГ]?\W*\d/;
const SEPARATOR_RE = /^[-=_.\s]{5,}$/;
const HEADER_END_RE = /ДДВ\s*БРОЈ/;
// OCR's spelling of the tax-number lines varies ("ДЕВ Број", "IB GPOJ:
// MK4430..."): a БРОЈ, or a long digit run, in the first lines ends the header
const HEADER_TAX_LINE_RE = /БРОЈ|\d{11,}/;
const HEADER_MAX_LINES = 15;
const TAX_NUMBER_RE = /(?:ДАН|ДДВ)\.?\s*БРОЈ\s*:?\s*(?:MK|МК)?\s*(\d{13})/;
// receipt title and number above the seller's name ("ФИСКАЛНА СМЕТКА", "#0286")
const HEADER_NOISE_RE = /^(ФИСКАЛНА\s*СМЕТКА|#\s*\d+)$/;
// Tesseract reads М as Н ("ПРОНЕТ") and adds dots ("ВКУПЕН. ПРОМЕТ")
const TOTAL_RE = /ВКУПЕН\W*ПРО[МН]ЕТ[^\d]*(\d[\d.,]*)/;
// KAM can print the footer amounts a line below their labels: "ВКУПЕН ПРОМЕТ"
// alone, then "ВКУПНО ДДВ   2090,00" (the total), so take the next line's last amount
const TOTAL_LABEL_RE = /ВКУПЕН\W*ПРО[МН]ЕТ\W*$/;
const LAST_AMOUNT_RE = /(\d[\d.,]*[.,]\d{2})\s*$/;
// Vero prints "ДАТУМ 21-10-2026 ЧАС 18:42:38"
// matched on the raw line: OCR mangles ДАТУМ ("IATYN") and the separators
// ("23-11-2826. 14:11:12"); the digits are checked by plausibleReceiptDate
const DATE_RE = /(\d{2})\W{1,2}(\d{2})\W{1,2}(\d{4})\W{1,3}(?:ЧАС\W*)?(\d{1,2})\W(\d{2})\W(\d{2})/;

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
 * - Latin b -> Б: the website's Tesseract reads a printed Б as "b" (KAM
 *   receipt, 2026-11-23: every Б line)
 * Deliberately NOT mapped, for lack of evidence: "6" for Б, and Г (maybe
 * "r" or "T"). Guessing wrong there would silently assign the wrong VAT
 * rate, so those lines are still dropped until a real receipt shows the
 * actual misreads.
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
  b: VatClassEnum.Reduced5,
  Г: VatClassEnum.Zero,
  г: VatClassEnum.Zero,
};

// Tesseract's digit reads of the VAT letter (website, 2026-11 photos from
// KAM, Spar and Vero): Б as 6, 5 or 8 (В is 10%, rare on grocery receipts,
// and its own misread is Latin B), А as 4. Only used after a two-decimal price.
const VAT_DIGIT_ALIASES: Record<string, VatClassEnum> = {
  '4': VatClassEnum.Standard,
  '5': VatClassEnum.Reduced5,
  '6': VatClassEnum.Reduced5,
  '8': VatClassEnum.Reduced5,
  '§': VatClassEnum.Reduced5,
};

// stray marks OCR picks up from the paper's edge, creases and shadows
const LEADING_JUNK_RE = /^[\s|\\/!¥"'`“”„«».,:;~_[\]{}()©*-]+/;
// a dot only after a VAT letter or digit ("206,00 5."), not after a word ("ПР.")
const TRAILING_JUNK_RE = /[\s|\\!:;~_[\]{}()©*„“”]+$|(?<=\s[\dA-Za-zА-Яа-я])\.$/;
const STRAY_MARKS_RE = /[~©„“”«»¥]/g;

/**
 * One OCR row cleaned for parsing: edge junk off, "1005, 00" joined, and a
 * VAT letter read glued to the price ("35,086" for "35,00 Б") split off.
 */
export function cleanOcrLine(raw: string): string {
  return raw
    .replace(STRAY_MARKS_RE, ' ')
    .replace(LEADING_JUNK_RE, '')
    .replace(TRAILING_JUNK_RE, '')
    .replace(/(\d)[,.]\s+(\d{2})(?!\d)/g, '$1,$2')
    .replace(/(\s\d[\d.]*,\d{2})([4568bБб])$/, '$1 $2')
    // a stray mark before the VAT letter: "165,08 fA"
    .replace(/(\s\d[\d.]*,\d{2}\s+)[a-zа-я]([AБВГАB])$/, '$1$2')
    // "158,008 b": the letter read twice, once glued as a third decimal
    .replace(/(\s\d[\d.]*,\d{2})\d(\s+\S)$/, '$1$2')
    .trim();
}

export function normalizeVatLetter(letter: string): VatClassEnum | undefined {
  return VAT_LETTER_ALIASES[letter];
}

/** Fiscal receipts print local Macedonian time with no zone marker. */
export const RECEIPT_TIME_ZONE = 'Europe/Skopje';

// "usually cheaper elsewhere" (ReceiptsService.usuallyCheaper): weeks looked
// back, how much cheaper a week must be (share and den, both), in what share
// of the weeks both chains sold it, and the fewest such weeks
export const RECEIPT_CHEAPER_WEEKS = 8;
export const RECEIPT_CHEAPER_MIN_SHARE = 0.03;
export const RECEIPT_CHEAPER_MIN_DEN = 1;
export const RECEIPT_CHEAPER_MOST = 0.75;
export const RECEIPT_CHEAPER_MIN_WEEKS = 4;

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
 * The code's payload is `AC{serial}AC{serial2}AC{n}` in ASCII, then binary.
 * The two serials are the two `AC…` numbers printed under the code; they are
 * usually equal, but some registers print two different ones (Spar M.75,
 * AC455111296 / AC455805664, 2026-11-15), so the first is the device serial
 * and the second isn't checked against it.
 * {n} (8 digits) is the same on every receipt from one register, so it is
 * NOT the receipt number: keying on it made every later receipt from a till
 * come back as the first one (2026-12-03). The receipt number is the counter
 * printed beside ДАТУМ ("0066030"), stored little-endian in the first bytes
 * of the binary part (KAM `ee 01 01` = 66030, Spar `15 ea 04` = 322069, dm
 * `1c d3 01` = 119580; all checked against the printed receipt).
 *
 * Read as bytes, not a decoded UTF-8 string (latin1 maps every byte 1:1).
 * A scanner that decoded the code as UTF-8 (the phone's camera) turns bytes
 * over 0x7f into U+FFFD (EF BF BD once re-encoded): the counter is lost, so
 * receiptNumber is left out rather than keyed wrongly, and the caller reads
 * the printed one instead (printedReceiptNumber).
 */
const QR_PREFIX_RE = /^AC(\d+)AC(\d+)AC(\d{8})/;
const QR_PREFIX_LOOSE_RE = /^AC(\d+)AC(\d+)AC(\d+)/;
const COUNTER_BYTES = 4;
const RECEIPT_NUMBER_DIGITS = 7;
const LOSSY_DECODE = Buffer.from([0xef, 0xbf, 0xbd]);

const formatReceiptNumber = (counter: number) => String(counter).padStart(RECEIPT_NUMBER_DIGITS, '0');

export function parseQrPayload(bytes: Buffer): IParsedQrPayload {
  const text = bytes.toString('latin1');
  const match = QR_PREFIX_RE.exec(text) ?? QR_PREFIX_LOOSE_RE.exec(text);
  if (!match) {
    throw new ReceiptParseError('Unrecognized QR payload');
  }
  const [prefix, serialA] = match;
  const deviceSerial = `AC${serialA}`;
  const counterTail = bytes.subarray(prefix.length);
  const counterBytes = counterTail.subarray(0, COUNTER_BYTES);
  // decoded as UTF-8 anywhere means everywhere: only plain ASCII bytes are
  // still the original ones (C3 A9 would have come through as one E9)
  const isLost =
    counterBytes.length < COUNTER_BYTES || (counterTail.includes(LOSSY_DECODE) && counterBytes.some((b) => b > 0x7f));
  if (isLost) return { deviceSerial, counterTail };
  return { deviceSerial, receiptNumber: formatReceiptNumber(counterBytes.readUInt32LE(0)), counterTail };
}

/** What a UTF-8 decoding scanner (apps/mobile's qr-payload helper) sends for this counter. */
const lossyCounter = (counter: number): Buffer => {
  const raw = Buffer.alloc(COUNTER_BYTES);
  raw.writeUInt32LE(counter);
  return Buffer.concat(
    [...raw.toString('utf8')].map((char) => {
      const code = char.codePointAt(0) ?? 0;
      return code <= 0xff ? Buffer.from([code]) : Buffer.from(char, 'utf8');
    }),
  );
};

const PRINTED_NUMBER_RE = /(?<!\d)\d{7}(?!\d)/;
const ONLY_NUMBER_RE = /^\s*\d{7}\s*$/;

/**
 * The receipt number printed beside ДАТУМ ("0041528   ДАТУМ 15-11-2026
 * 19:05:30"), or alone on the line above or below it, for a code whose
 * counter was lost. The font's slashed zero is sometimes read as 8 or 6,
 * so the number is held against what is left of the counter: when it
 * can't have produced those bytes, the reading with the fewest 8/6 turned
 * back into 0 that can is taken. With nothing fitting, the number as read.
 */
export function printedReceiptNumber(lines: string[], counterTail: Buffer): string | undefined {
  const dateIndex = lines.findLastIndex((line) => DATE_RE.test(line));
  if (dateIndex < 0) return undefined;
  const beside = [lines[dateIndex - 1], lines[dateIndex + 1]].find((line) => line !== undefined && ONLY_NUMBER_RE.test(line));
  const printed = PRINTED_NUMBER_RE.exec(lines[dateIndex])?.[0] ?? beside?.trim();
  if (!printed) return undefined;

  const fits = (candidate: string) => {
    const expected = lossyCounter(Number(candidate));
    return counterTail.subarray(0, expected.length).equals(expected);
  };
  let readings = [printed];
  for (const [index, digit] of [...printed].entries()) {
    if (digit !== '8' && digit !== '6') continue;
    readings = readings.flatMap((r) => [r, `${r.slice(0, index)}0${r.slice(index + 1)}`]);
  }
  const changes = (reading: string) => [...reading].filter((digit, i) => digit !== printed[i]).length;
  return readings.sort((a, b) => changes(a) - changes(b)).find(fits) ?? printed;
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
/** Index of the last tax-number line in the header, or -1 (see HEADER_TAX_LINE_RE). */
function headerEndIndex(ocrLines: string[]): number {
  let end = -1;
  ocrLines.slice(0, HEADER_MAX_LINES).forEach((line, i) => {
    if (HEADER_TAX_LINE_RE.test(normalizeMarkerText(line))) end = i;
  });
  return end;
}

interface IRawNumbers {
  rawQty?: string;
  rawUnit?: string;
  rawTotal: string;
}

/** A row holding two items, split after the first one's VAT letter (the second half is checked again). */
function splitMergedItems(line: string): string[] {
  const match = MERGED_ITEMS_RE.exec(line);
  if (!match || FOOTER_START_RE.test(normalizeMarkerText(line))) return [line];
  return [match[1], ...splitMergedItems(match[2])];
}

/**
 * Ramstore's till cuts a name at exactly 20 characters, mid-word ("ФРУКТАЛ СОК
 * ОД ПОРТО" / "КАЛ 50% 0.2Л", receipt #0180, 2026-10-21); the other chains wrap
 * between words, at up to 24.
 */
const RAMSTORE_TAX_NUMBER = '4030003488730';
const RAMSTORE_NAME_WIDTH = 20;

/**
 * An item's name lines as one name. With a cut width, a line that fills it and
 * ends in a letter runs on into a next line that starts with one. A word that
 * happens to end at the cut is joined to the next too: the print can't tell
 * them apart, and it's the rarer case.
 */
function joinNameLines(parts: string[], cutWidth?: number): string {
  let name = '';
  parts.forEach((part, i) => {
    const previous = parts[i - 1]?.trim() ?? '';
    const isCut = previous.length === cutWidth && /\p{L}$/u.test(previous) && /^\p{L}/u.test(part.trim());
    name += isCut ? part.trim() : ` ${part.trim()}`;
  });
  return name.replace(/\s+/g, ' ').trim();
}

export function parseReceiptBody(ocrLinesIn: string[], now: Date = new Date()): IParsedReceiptBody {
  const ocrLines = ocrLinesIn.map(cleanOcrLine).flatMap(splitMergedItems);
  const header = parseReceiptHeader(ocrLines);
  const isRamstore = header.taxNumbers.some((read) => closestTaxNumber(read, [RAMSTORE_TAX_NUMBER]));
  const cutWidth = isRamstore ? RAMSTORE_NAME_WIDTH : undefined;
  const lines: (IParsedReceiptLine & IRawNumbers)[] = [];
  let total: number | undefined;
  let rawTotal: string | undefined;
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
  const headerEnd = headerEndIndex(ocrLines);
  let done = false;
  let pending: { chainSku?: string; qty: number; unitPrice: number; rawQty?: string; rawUnit?: string } | undefined;
  let names: string[] = [];
  // the name lines of each item, for a photo read with its prices a line too high
  const nameGroups: string[][] = [];
  let totalOnNextLine = false;

  for (const [index, rawLine] of ocrLines.entries()) {
    const line = rawLine.trim();
    const markerLine = normalizeMarkerText(line);

    if (totalOnNextLine && line) {
      totalOnNextLine = false;
      const amount = LAST_AMOUNT_RE.exec(line);
      if (amount) {
        rawTotal = amount[1];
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
      rawTotal = totalMatch[1];
      total = parseMkNumber(totalMatch[1]) ?? undefined;
      done = true;
      continue;
    }
    const dateMatch = DATE_RE.exec(line);
    if (dateMatch) {
      const [dd, mm, yyyy] = dateMatch.slice(1, 4);
      const [hh, min, ss] = dateMatch.slice(4).map(Number);
      const date = hh < 24 && min < 60 && ss < 60 ? plausibleReceiptDate({ dd, mm, yyyy }, now) : undefined;
      // printed in Skopje local time, whatever zone the server runs in
      if (date) purchasedAt = zonedWallTimeToDate(date.year, date.month, date.day, hh, min, ss);
      continue;
    }
    if (index <= headerEnd) {
      continue;
    }
    if (done || !line) {
      continue;
    }
    if (FOOTER_START_RE.test(markerLine) && (lines.length > 0 || names.length > 0 || pending)) {
      done = true;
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
        pending = { chainSku, qty, unitPrice, rawQty: qtyRaw, rawUnit: unitRaw };
      }
      continue;
    }

    const letterMatch = LINE_TOTAL_RE.exec(line) ?? LINE_TOTAL_DIGIT_RE.exec(line);
    const itemMatch = letterMatch ?? TOTAL_ONLY_RE.exec(line) ?? TOTAL_ONLY_DIGIT_RE.exec(line);
    const isTotalOnly = !letterMatch && !!itemMatch;
    if (itemMatch) {
      const letter = isTotalOnly ? itemMatch[2] : itemMatch[3];
      const vatClass = normalizeVatLetter(letter) ?? VAT_DIGIT_ALIASES[letter];
      const lineTotal = parseMkNumber(isTotalOnly ? itemMatch[1] : itemMatch[2]);
      if (vatClass && lineTotal !== null) {
        const nameParts = isTotalOnly ? names : [...names, itemMatch[1].trim()];
        const rawString = joinNameLines(nameParts, cutWidth);
        if (rawString) {
          nameGroups.push(nameParts);
          lines.push({
            ...(pending?.chainSku ? { chainSku: pending.chainSku } : {}),
            rawString,
            qty: pending?.qty ?? 1,
            unitPrice: pending?.unitPrice ?? lineTotal,
            lineTotal,
            vatClass,
            rawQty: pending?.rawQty,
            rawUnit: pending?.rawUnit,
            rawTotal: isTotalOnly ? itemMatch[1] : itemMatch[2],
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
        pending = { ...pending, qty, unitPrice, rawQty: tail[2], rawUnit: tail[3] };
        names.push(tail[1].trim());
      } else {
        names.push(line);
      }
      names = names.slice(-3);
    }
  }

  rejoinShiftedNames(nameGroups, pending ? [] : names).forEach((parts, i) => {
    lines[i].rawString = joinNameLines(parts, cutWidth);
  });

  // slashed zeros read as 8/6: let the receipt's own arithmetic decide
  const repaired = repairZeroMisreads(lines, rawTotal);
  const outLines: IParsedReceiptLine[] = repaired.lines.map(({ rawQty: _q, rawUnit: _u, rawTotal: _t, ...line }) => line);
  return { lines: outLines, total: rawTotal === undefined ? total : repaired.total, purchasedAt, ...header };
}

/** The seller's tax numbers and the header lines above them (company, shop, address). */
export function parseReceiptHeader(ocrLinesIn: string[]): { taxNumbers: string[]; headerLines: string[] } {
  const ocrLines = ocrLinesIn.map(cleanOcrLine);
  const taxNumbers: string[] = [];
  const headerLines: string[] = [];
  const headerEnd = headerEndIndex(ocrLines);
  let inHeader = true;
  for (const [index, raw] of ocrLines.entries()) {
    const line = raw.trim();
    const marker = normalizeMarkerText(line);
    const tax = TAX_NUMBER_RE.exec(marker);
    // a misspelled label ("NAH. KPO: 1930999361839"): any 13-digit run on a
    // tax-number line; the service matches it to the closest known number
    const loose = !tax && HEADER_TAX_LINE_RE.test(marker) && index <= headerEnd ? /(?<!\d)\d{13}(?!\d)/.exec(line) : null;
    const number = tax?.[1] ?? loose?.[0];
    if (number || (HEADER_TAX_LINE_RE.test(marker) && index <= headerEnd)) {
      if (number && !taxNumbers.includes(number)) taxNumbers.push(number);
      inHeader = false;
      if (index >= headerEnd) break;
      continue;
    }
    if (HEADER_END_RE.test(marker)) break;
    if (inHeader && line && !HEADER_NOISE_RE.test(marker)) headerLines.push(line);
  }
  return { taxNumbers, headerLines };
}

export { closestTaxNumber };
