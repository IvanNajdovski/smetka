/** One simplified spelling for search, in step with the database's
 *  search_skeleton() (migration 0097): lower case, Macedonian (and Serbian)
 *  Cyrillic and Latin diacritics folded to plain Latin letters, digraphs
 *  shortened. "Чоколада", "čokolada", "chokolada" and "cokolada" all become
 *  "cokolada"; "Шампон" and "ŠAMPON" become "sampon". Search-only, never
 *  shown. */

const FROM = 'абвгдѓежзѕијклљмнњопрстќуфхцчџшћђčćšžđçëwyqё';
const TO = 'abvgdgezzzijkllmnnoprstkufhccdscdccszdcevike';
const FOLD = new Map([...FROM].map((ch, i) => [ch, TO[i]]));
const DIGRAPHS: [string, string][] = [
  ['ch', 'c'],
  ['sh', 's'],
  ['zh', 'z'],
  ['kj', 'k'],
  ['gj', 'g'],
  ['dj', 'd'],
  ['dz', 'z'],
  ['lj', 'l'],
  ['nj', 'n'],
];

export const searchSkeleton = (text: string): string => {
  let out = '';
  for (const ch of text.toLowerCase()) out += FOLD.get(ch) ?? ch;
  // one after another, like the SQL's nested replace()
  for (const [from, to] of DIGRAPHS) out = out.split(from).join(to);
  return out;
};

/** words this long or longer also match a near spelling (typos, endings:
 *  "chokolate", "чоколадо" for "чоколада"); shorter ones only match as
 *  typed, or "milka" would find every "milk" */
export const FUZZY_MIN_WORD_LENGTH = 6;

/** the words of a search, simplified, at most 8 */
export const searchWords = (q: string | undefined): string[] =>
  (q ?? '').split(/\s+/).filter(Boolean).slice(0, 8).map(searchSkeleton).filter(Boolean);
