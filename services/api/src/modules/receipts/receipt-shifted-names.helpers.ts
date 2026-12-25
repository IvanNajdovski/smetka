/** a size or count closing a name: "2-5КГ 28П", "НАТУР 400Г", "4Х17Г", "11-18КГ 34ПАР" */
const SIZE_END_RE = /\d\s*(?:КГ|ГР?|МЛ|Л|М|ПАР|П|КОМ|[TТ])\.?$/iu;

/**
 * dm, Spar and KAM wrap a name over two printed lines with the price beside
 * the second. A photo reader can put every price one line too high (Gemini's
 * fallback model on a curled receipt, 2026-12-25):
 *   БЕБИЛОВЕ ПЕЛЕНИ ЊУБОРН   235,00 Б
 *   2-5КГ 28П
 *   ДМ БИО ПАРЧИЊА ДОМАТ      65,00 Б
 *   НАТУР 400Г
 * and each name then starts with the end of the one before. Prices are
 * right, only the name lines move back.
 *
 * `groups` are the name lines read up to each price, `leftover` the ones
 * after the last price. Seen from the end: when a line after an item's price
 * is its own, the price stood on its first name line, so whatever the group
 * holds before that belongs to the item above, and so on up. A receipt read
 * right has nothing left over and is returned as it is.
 */
export function rejoinShiftedNames(groups: string[][], leftover: string[]): string[][] {
  const out = groups.map((parts) => [...parts]);
  const isWrapped = groups.some((parts) => parts.length > 1) || groups.length === 1;
  // the first item has nothing above it: read shifted, it is one line
  const isAllShifted = leftover.length === 1 && isWrapped && groups[0]?.length === 1;
  if (isAllShifted) out[out.length - 1].push(leftover[0]);

  // only some prices too high: a third name line, the first one closing a name
  let isShifted = isAllShifted;
  for (let i = groups.length - 1; i > 0; i -= 1) {
    const parts = groups[i];
    const isMixed = parts.length > 2 && groups[i - 1].length === 1 && SIZE_END_RE.test(parts[0]);
    if (parts.length > 1 && (isShifted || isMixed)) {
      out[i - 1].push(out[i].shift()!);
      isShifted = isAllShifted;
    }
  }
  return out;
}
