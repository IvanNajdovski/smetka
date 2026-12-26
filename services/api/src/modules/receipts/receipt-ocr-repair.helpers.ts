/**
 * Repairs for OCR misreads on thermal receipts, found on real photos read by
 * the website's Tesseract (KAM, Spar, Vero, Tinex, 2026-11). The receipt font
 * prints a slashed zero, which comes back as 8 or 6; the arithmetic on the
 * receipt (qty x unit price = line total, lines add up to ВКУПЕН ПРОМЕТ)
 * says which of those digits were really zeros.
 */

// digits Tesseract reads in place of the receipt font's slashed zero
const ZERO_LOOKALIKES = new Set(['8', '6']);
// a number with more look-alike digits than this keeps its other ones as read
const MAX_ZERO_SWAPS = 4;
// the server's total check allows this much (cash totals round to the denar)
const TOTAL_TOLERANCE = 0.5;
// the search over every line's readings keeps at most this many partial sums
const MAX_SEARCH_STATES = 20000;
// a shelf price (a line with no "qty x unit") or a total ending in a lone
// cent ("175,08") is far less likely than a round one, so such a reading
// costs this much more
const ODD_CENTS_COST = 1.5;

export interface INumberVariant {
  value: number;
  changes: number;
}

/** "1.234,56" -> 1234.56 (Macedonian decimal comma; dots group thousands). */
export function parseMkAmount(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(/\./g, '').replace(',', '.');
  // "894," (the decimals lost) reads as 894
  if (!/^\d+(\.\d*)?$/.test(cleaned)) return null;
  return Number(cleaned);
}

/**
 * The number as read, then with 8s and 6s turned into zeros, fewest changes
 * first ("26,80" -> 26.8, 26.0). Only the rightmost MAX_ZERO_SWAPS such
 * digits are tried.
 */
export function zeroVariants(raw: string): INumberVariant[] {
  const chars = [...raw];
  const spots = chars
    .map((c, i) => (ZERO_LOOKALIKES.has(c) ? i : -1))
    .filter((i) => i >= 0)
    .slice(-MAX_ZERO_SWAPS);
  const seen = new Map<number, number>();
  for (let mask = 0; mask < 1 << spots.length; mask += 1) {
    const next = [...chars];
    let changes = 0;
    spots.forEach((spot, bit) => {
      if (mask & (1 << bit)) {
        next[spot] = '0';
        changes += 1;
      }
    });
    const value = parseMkAmount(next.join(''));
    if (value === null) continue;
    const known = seen.get(value);
    if (known === undefined || changes < known) seen.set(value, changes);
  }
  return [...seen.entries()].map(([value, changes]) => ({ value, changes })).sort((a, b) => a.changes - b.changes);
}

export interface IRepairableLine {
  qty: number;
  unitPrice: number;
  lineTotal: number;
  // the numbers as printed; qty/unit only when the receipt printed "qty x unit"
  rawQty?: string;
  rawUnit?: string;
  rawTotal: string;
}

interface ILineOption {
  qty: number;
  unitPrice: number;
  lineTotal: number;
  changes: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

// every reading of one line that is self-consistent, fewest changes first
function lineOptions(line: IRepairableLine): ILineOption[] {
  const totals = zeroVariants(line.rawTotal);
  if (line.rawQty === undefined || line.rawUnit === undefined) {
    // nothing to check against: any reading of the total, qty as read
    return totals.map((t) => ({ qty: line.qty, unitPrice: round2(t.value / line.qty), lineTotal: t.value, changes: t.changes }));
  }
  const options: ILineOption[] = [];
  for (const q of zeroVariants(line.rawQty)) {
    if (q.value <= 0) continue;
    for (const u of zeroVariants(line.rawUnit)) {
      for (const t of totals) {
        // weighed items round qty x unit to the deni
        if (Math.abs(round2(q.value * u.value) - t.value) <= 0.011) {
          options.push({ qty: q.value, unitPrice: u.value, lineTotal: t.value, changes: q.changes + u.changes + t.changes });
        }
      }
    }
  }
  if (options.length > 0) return options.sort((a, b) => a.changes - b.changes);
  // qty x unit can't be made to fit (another digit misread): readings of the total alone
  return totals.map((t) => ({ qty: line.qty, unitPrice: line.unitPrice, lineTotal: t.value, changes: t.changes }));
}

/**
 * Picks, per line, the reading that makes "qty x unit = total" hold, and then
 * the readings that make the lines add up to ВКУПЕН ПРОМЕТ, with the fewest
 * digits changed over the whole receipt (any number of lines: a KAM receipt
 * with three "175,88"-style prices and a "1677,08" total needs four).
 * Lines and total stay as read when nothing fits.
 */
export function repairZeroMisreads<T extends IRepairableLine>(
  lines: T[],
  rawTotal: string | undefined,
): { lines: T[]; total?: number } {
  const options = lines.map(lineOptions);
  // each line's own best reading (or as read, when no reading is consistent)
  const base: ILineOption[] = lines.map((line, i) => options[i][0] ?? { ...line, changes: 0 });
  const build = () => lines.map((line, i) => ({ ...line, qty: base[i].qty, unitPrice: base[i].unitPrice, lineTotal: base[i].lineTotal }));
  const readTotal = rawTotal === undefined ? undefined : (parseMkAmount(rawTotal) ?? undefined);
  if (rawTotal === undefined) return { lines: build(), total: readTotal };

  // per line, its readings with distinct totals, as extra cost over its best
  const oddCents = (i: number, o: ILineOption) =>
    lines[i].rawQty === undefined && Math.round(o.lineTotal * 100) % 10 !== 0 ? ODD_CENTS_COST : 0;
  const choices = options.map((opts, i) => {
    const byTotal = new Map<number, { option: ILineOption; cost: number }>();
    byTotal.set(base[i].lineTotal, { option: base[i], cost: 0 });
    for (const o of opts) {
      const cost = o.changes + oddCents(i, o) - base[i].changes - oddCents(i, base[i]);
      const known = byTotal.get(o.lineTotal);
      if (!known || cost < known.cost) byTotal.set(o.lineTotal, { option: o, cost });
    }
    return [...byTotal.values()];
  });

  // sums in cents -> cheapest way to reach them; picks[i] indexes choices[i]
  let states = new Map<number, { cost: number; picks: number[] }>([[0, { cost: 0, picks: [] }]]);
  for (const lineChoices of choices) {
    const next = new Map<number, { cost: number; picks: number[] }>();
    for (const [sum, state] of states) {
      lineChoices.forEach((choice, k) => {
        const key = sum + Math.round(choice.option.lineTotal * 100);
        const cost = state.cost + choice.cost;
        const known = next.get(key);
        if (!known || cost < known.cost) next.set(key, { cost, picks: [...state.picks, k] });
      });
    }
    states =
      next.size > MAX_SEARCH_STATES
        ? new Map([...next.entries()].sort((a, b) => a[1].cost - b[1].cost).slice(0, MAX_SEARCH_STATES))
        : next;
  }

  let best: { cost: number; gap: number; total: number; picks: number[] } | undefined;
  for (const t of zeroVariants(rawTotal)) {
    for (const [sum, state] of states) {
      const gap = Math.abs(sum / 100 - t.value);
      if (gap > TOTAL_TOLERANCE) continue;
      const cost = state.cost + t.changes + (Math.round(t.value * 100) % 10 !== 0 ? ODD_CENTS_COST : 0);
      if (!best || cost < best.cost || (cost === best.cost && gap < best.gap)) best = { cost, gap, total: t.value, picks: state.picks };
    }
  }
  if (!best) return { lines: build(), total: readTotal };
  best.picks.forEach((k, i) => {
    base[i] = choices[i][k].option;
  });
  return { lines: build(), total: best.total };
}

// pairs of digits OCR confuses on receipt fonts, each costing half a mismatch
const CONFUSABLE_DIGITS = new Set(['08', '80', '06', '60', '39', '93', '14', '41', '68', '86', '17', '71']);
const MAX_TAX_NUMBER_COST = 3;

/**
 * A misread 13-digit tax number -> the known one it most likely is, or
 * undefined when none is close or two are equally close. Confusable digits
 * (8/0, 6/0, 3/9, 1/4, 1/7) cost half a mismatch.
 */
export function closestTaxNumber(read: string, known: string[]): string | undefined {
  const scored = known
    .filter((k) => k.length === read.length)
    .map((k) => {
      let cost = 0;
      for (let i = 0; i < k.length; i += 1) {
        if (k[i] !== read[i]) cost += CONFUSABLE_DIGITS.has(k[i] + read[i]) ? 0.5 : 1;
      }
      return { k, cost };
    })
    .sort((a, b) => a.cost - b.cost);
  const [first, second] = scored;
  if (!first || first.cost > MAX_TAX_NUMBER_COST) return undefined;
  if (second && second.cost - first.cost < 1.5) return undefined;
  return first.k;
}

const TAX_NUMBER_WEIGHTS = [7, 6, 5, 4, 3, 2, 7, 6, 5, 4, 3, 2];

/** Whether a 13-digit tax number's last digit fits the others: all 11 known chains' do, and most misreads don't. */
export function isValidTaxNumber(number: string): boolean {
  if (!/^\d{13}$/.test(number)) return false;
  const rest = 11 - (TAX_NUMBER_WEIGHTS.reduce((sum, weight, i) => sum + weight * Number(number[i]), 0) % 11);
  return Number(number[12]) === (rest >= 10 ? 0 : rest);
}

// a date digit -> what it may really be (slashed zeros, and 2 read as 7)
const DATE_DIGIT_SWAPS: Record<string, string[]> = { '0': ['2', '8'], '8': ['0'], '6': ['0'], '7': ['2'] };

const ANNIVERSARY_DAYS = 31;

/**
 * A printed date with misread digits -> a plausible one. Only the year's last
 * two digits count ("2826" and "0026" are 2026). A date that isn't a real
 * day, is before 2025 or lies in the future is retried with 8/6 read as 0,
 * 0 read as 2 or 8 and 7 read as 2 (KAM's "27-11-2026" came back as
 * "77. 11- 7006"), fewest swaps first. undefined when nothing fits.
 *
 * 2026 read as 2025 is a real day too (blurred print, 2026-12-25), and a wrong
 * year finds no archived price. People scan what they just bought, so a date
 * whose next anniversary was in the last ANNIVERSARY_DAYS is that one.
 */
export function plausibleReceiptDate(
  parts: { dd: string; mm: string; yyyy: string },
  now: Date,
): { day: number; month: number; year: number } | undefined {
  // the raw digits, then each single swap, then each pair of swaps
  const variants = (raw: string) => {
    const one = (text: string) => {
      const out: string[] = [];
      for (let i = 0; i < text.length; i += 1) {
        for (const swap of DATE_DIGIT_SWAPS[text[i]] ?? []) {
          out.push(text.slice(0, i) + swap + text.slice(i + 1));
        }
      }
      return out;
    };
    const first = one(raw);
    return [...new Set([raw, ...first, ...first.flatMap(one)])];
  };
  const latest = now.getTime() + 2 * 24 * 3600 * 1000;
  const fits = (yy: string, mm: string, dd: string) => {
    const year = 2000 + Number(yy);
    const month = Number(mm);
    const day = Number(dd);
    if (year < 2025 || month < 1 || month > 12 || day < 1) return undefined;
    const at = Date.UTC(year, month - 1, day);
    if (new Date(at).getUTCDate() !== day || at > latest) return undefined;
    const next = Date.UTC(year + 1, month - 1, day);
    const isMisreadYear = next <= latest && now.getTime() - next <= ANNIVERSARY_DAYS * 24 * 3600 * 1000;
    return { day, month, year: isMisreadYear ? year + 1 : year };
  };
  const yys = variants(parts.yyyy.slice(-2));
  const mms = variants(parts.mm);
  const dds = variants(parts.dd);
  // fewest swaps overall first: variants are ordered by swap count
  for (let budget = 0; budget <= 3; budget += 1) {
    for (const [yi, yy] of yys.entries()) {
      for (const [mi, mm] of mms.entries()) {
        for (const [di, dd] of dds.entries()) {
          const swaps = (yi > 0 ? 1 : 0) + (mi > 0 ? 1 : 0) + (di > 0 ? 1 : 0);
          if (swaps !== budget) continue;
          const found = fits(yy, mm, dd);
          if (found) return found;
        }
      }
    }
  }
  return undefined;
}
