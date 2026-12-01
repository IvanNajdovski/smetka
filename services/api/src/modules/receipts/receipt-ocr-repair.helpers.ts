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
// combined repairs are tried on at most this many lines at once
const MAX_LINES_CHANGED = 2;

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
 * the readings (of at most MAX_LINES_CHANGED lines, plus the total) that make
 * the lines add up to ВКУПЕН ПРОМЕТ, with the fewest digits changed. Lines and
 * total stay as read when nothing fits.
 */
export function repairZeroMisreads<T extends IRepairableLine>(
  lines: T[],
  rawTotal: string | undefined,
): { lines: T[]; total?: number } {
  const options = lines.map(lineOptions);
  // each line's own best reading (or as read, when no reading is consistent)
  const base: ILineOption[] = lines.map((line, i) => options[i][0] ?? { ...line, changes: 0 });
  const baseLines = () => lines.map((line, i) => ({ ...line, qty: base[i].qty, unitPrice: base[i].unitPrice, lineTotal: base[i].lineTotal }));
  const readTotal = rawTotal === undefined ? undefined : (parseMkAmount(rawTotal) ?? undefined);
  if (rawTotal === undefined) return { lines: baseLines(), total: readTotal };

  const baseSum = base.reduce((sum, o) => sum + o.lineTotal, 0);
  // alternatives per line, as a change of the sum
  const swaps = options.flatMap((opts, i) =>
    opts
      .filter((o) => o !== options[i][0] && o.lineTotal !== base[i].lineTotal)
      .map((o) => ({ line: i, option: o, delta: o.lineTotal - base[i].lineTotal, cost: o.changes - base[i].changes })),
  );

  let best: { cost: number; total: number; picks: typeof swaps } | undefined;
  for (const t of zeroVariants(rawTotal)) {
    const consider = (picks: typeof swaps) => {
      const sum = baseSum + picks.reduce((s, p) => s + p.delta, 0);
      if (Math.abs(sum - t.value) > TOTAL_TOLERANCE) return;
      const cost = t.changes + picks.reduce((s, p) => s + p.cost, 0);
      if (!best || cost < best.cost) best = { cost, total: t.value, picks };
    };
    consider([]);
    if (MAX_LINES_CHANGED >= 1) for (const a of swaps) consider([a]);
    if (MAX_LINES_CHANGED >= 2) {
      for (let i = 0; i < swaps.length; i += 1) {
        for (let j = i + 1; j < swaps.length; j += 1) {
          if (swaps[i].line !== swaps[j].line) consider([swaps[i], swaps[j]]);
        }
      }
    }
  }
  if (!best) return { lines: baseLines(), total: readTotal };
  for (const pick of best.picks) base[pick.line] = pick.option;
  return { lines: baseLines(), total: best.total };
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

/**
 * A printed date with misread digits -> a plausible one. Only the year's last
 * two digits count ("2826" and "0026" are 2026). A date that isn't a real
 * day, is before 2025 or lies in the future is retried with 8/6 read as 0 and
 * 0 read as 2 or 8, fewest swaps first. undefined when nothing fits.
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
        for (const swap of text[i] === '0' ? ['2', '8'] : ZERO_LOOKALIKES.has(text[i]) ? ['0'] : []) {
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
    return { day, month, year };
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
