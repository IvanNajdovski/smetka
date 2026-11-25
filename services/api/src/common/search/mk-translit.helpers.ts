/** Macedonian Cyrillic <-> Latin transliteration, search-only (not display).
 *  Chains write raw catalogue strings in either script inconsistently — real
 *  examples seen live in this repo's own data: "PREKRIVKA ZA VOLAN" (Latin)
 *  sitting right next to "ОСВЕЖУВАЧ ЗА АВТОМ..." (Cyrillic) products in the
 *  SAME category. An admin searching "kabel" should also find "кабел", and
 *  vice versa — this generates the other script's form of a search term so
 *  callers can OR it into an ilike match, rather than requiring the admin
 *  to know which script a given raw string happened to be entered in. */

const MK_DIGRAPHS: [cyr: string, lat: string][] = [
  ['ѓ', 'gj'],
  ['ж', 'zh'],
  ['ѕ', 'dz'],
  ['љ', 'lj'],
  ['њ', 'nj'],
  ['ќ', 'kj'],
  ['ч', 'ch'],
  ['џ', 'dj'],
  ['ш', 'sh'],
];

const MK_SINGLE: [cyr: string, lat: string][] = [
  ['а', 'a'],
  ['б', 'b'],
  ['в', 'v'],
  ['г', 'g'],
  ['д', 'd'],
  ['е', 'e'],
  ['з', 'z'],
  ['и', 'i'],
  ['ј', 'j'],
  ['к', 'k'],
  ['л', 'l'],
  ['м', 'm'],
  ['н', 'n'],
  ['о', 'o'],
  ['п', 'p'],
  ['р', 'r'],
  ['с', 's'],
  ['т', 't'],
  ['у', 'u'],
  ['ф', 'f'],
  ['х', 'h'],
  ['ц', 'c'],
];

const CYR_TO_LAT = new Map<string, string>([...MK_DIGRAPHS, ...MK_SINGLE]);

// Latin spellings typed with diacritics (Serbo-Croatian keyboards, chains'
// own Latin names): read only, never produced by cyrillicToLatin
const LAT_EXTRA: [cyr: string, lat: string][] = [
  ['џ', 'dž'],
  ['ч', 'č'],
  ['ќ', 'ć'],
  ['ш', 'š'],
  ['ж', 'ž'],
  ['ѓ', 'đ'],
];

// longest Latin token first — greedy match so e.g. "zh" isn't parsed as "z"+"h"
const LAT_TO_CYR_ENTRIES: [lat: string, cyr: string][] = [...MK_DIGRAPHS, ...LAT_EXTRA, ...MK_SINGLE]
  .map(([cyr, lat]): [string, string] => [lat, cyr])
  .sort((a, b) => b[0].length - a[0].length);

export function cyrillicToLatin(text: string): string {
  let out = '';
  for (const ch of text.toLowerCase()) {
    out += CYR_TO_LAT.get(ch) ?? ch;
  }
  return out;
}

export function latinToCyrillic(text: string): string {
  const lower = text.toLowerCase();
  let out = '';
  let i = 0;
  while (i < lower.length) {
    const hit = LAT_TO_CYR_ENTRIES.find(([lat]) => lower.startsWith(lat, i));
    if (hit) {
      out += hit[1];
      i += hit[0].length;
    } else {
      out += lower[i];
      i += 1;
    }
  }
  return out;
}

const HAS_LATIN = /[a-zA-ZčćšžđČĆŠŽĐ]/;
const HAS_CYRILLIC = /[Ѐ-ӿ]/;

/** every script variant of `term` worth searching with — the original,
 *  plus its transliteration into the other script if it looks like it's
 *  written in one script only (a mixed-script term is left alone, nothing
 *  useful to transliterate). */
export function searchVariants(term: string): string[] {
  const variants = new Set([term]);
  const hasLatin = HAS_LATIN.test(term);
  const hasCyrillic = HAS_CYRILLIC.test(term);
  if (hasLatin && !hasCyrillic) {
    variants.add(latinToCyrillic(term));
  } else if (hasCyrillic && !hasLatin) {
    variants.add(cyrillicToLatin(term));
  }
  return Array.from(variants);
}
