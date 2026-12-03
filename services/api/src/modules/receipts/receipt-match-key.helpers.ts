/**
 * A script-blind key for matching a receipt line to a chain's price-list
 * listing. Spar prints receipts in Cyrillic ("ЧОКОЛАДЕН МАФИН СО ЧОКО
 * ПАРЧ.100грСТОКСО") but publishes its price list typed on a Latin keyboard
 * with YUSCII stand-ins ("ЧOKOLADEN MAFIN SO ЧOKO PARЧ.100grSTOKSO", "SPANA]"
 * = СПАНАЌ, "SIREWE" = СИРЕЊЕ). Both reduce to the same key: lowercase,
 * every letter mapped to one Latin letter, everything else dropped.
 *
 * KEY_FROM/KEY_TO are one-to-one character lists so the same mapping runs
 * in Postgres (translate()) and here; keep them the same length.
 */
export const KEY_FROM =
  'абвгдѓежзѕијклљмнњопрстќуфхцчџш' + // Cyrillic
  'wqx]}[{^~@`|\\'; // Spar's Latin-keyboard stand-ins: њ љ џ ќ ќ ш ш ч ч ж ж ѓ ѓ
export const KEY_TO =
  'abvgdgezzzijkllmnnoprstkufhcccs' +
  'nlckksscczzgg';

const TABLE = new Map(Array.from(KEY_FROM).map((ch, i) => [ch, KEY_TO[i]]));

export function receiptMatchKey(text: string): string {
  return Array.from(text.toLowerCase(), (ch) => TABLE.get(ch) ?? ch)
    .join('')
    .replace(/[^a-z0-9]/g, '');
}

// Latin letters Tesseract returns for a printed Cyrillic capital (website
// scans: "CANYH ДОВЕ" = САПУН ДОВЕ, "TA3MPAHA" = ГАЗИРАНА). The usual
// look-alikes, plus N for П, D for Д and Y for У; ambiguous reads (M for И,
// U for Ц) keep their first meaning.
const LATIN_TO_CYRILLIC: Record<string, string> = {
  A: 'А', B: 'В', C: 'С', D: 'Д', E: 'Е', H: 'Н', J: 'Ј', K: 'К', M: 'М', N: 'П',
  O: 'О', P: 'Р', T: 'Т', X: 'Х', Y: 'У',
  a: 'а', c: 'с', e: 'е', o: 'о', p: 'р', x: 'х', y: 'у',
};

/**
 * A receipt name with Latin look-alike letters read back as Cyrillic, for a
 * second matching try when the name as read finds nothing (a real Latin
 * name such as NIVEA is matched as printed first). A 3 between letters is
 * З. Words without Latin letters are left alone.
 */
export function cyrillicLookalikes(text: string): string {
  return text.replace(/[^\s]+/g, (word) => {
    if (!/[A-Za-z]/.test(word)) return word;
    return Array.from(word, (ch) => LATIN_TO_CYRILLIC[ch] ?? ch)
      .join('')
      .replace(/(?<=[А-Яа-яЃЌЉЊЏЅЈ])3|3(?=[А-Яа-яЃЌЉЊЏЅЈ])/g, 'З');
  });
}

/**
 * Key letters the website's Tesseract confuses on receipt fonts, folded
 * together in the fuzzy pass only, on both sides: Б read as B (b/v), Л as M
 * (l/m), Ж as K (z/k), Г as F (f/g). "BEAMA CBEKO" (БЕЛЛА СВЕЖО, KAM
 * 2026-11-27) scored 0.60 against БЕЛА trout and 0.61 against ЦРВЕНА; folded,
 * 0.86 and 0.74. Applied to the Latin key, not the Cyrillic text, so Spar's
 * Latin-typed lists ("MLEKO") fold the same way. The price still has to agree.
 */
export const FOLD_FROM = 'blzf';
export const FOLD_TO = 'vmkg';
const FOLD = new Map(Array.from(FOLD_FROM).map((ch, i) => [ch, FOLD_TO[i]]));

/**
 * A receipt name as words for trigram similarity (the OCR fuzzy pass): Latin
 * look-alikes read back as Cyrillic, then the script-blind letters of
 * receiptMatchKey with confusable letters folded (FOLD_FROM), keeping word
 * breaks. receipts.service's matchByFuzzyAndPrice builds the same text from
 * a listing's raw_string in Postgres.
 */
export function fuzzyMatchKey(text: string): string {
  return Array.from(cyrillicLookalikes(text).toLowerCase(), (ch) => TABLE.get(ch) ?? ch)
    .map((ch) => FOLD.get(ch) ?? ch)
    .join('')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
