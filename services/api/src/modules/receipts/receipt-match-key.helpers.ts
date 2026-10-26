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
