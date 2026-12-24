import { sql, type SQL } from 'drizzle-orm';

// a size ("150г", "2x75 мл", "1.45 кг"); never a percentage, a shade or an age
const SIZE = '\\d+([.,]\\d+)?\\s*([xх*]\\s*\\d+([.,]\\d+)?\\s*)?(кг|г|мл|л|ком|см|мм|м)(?![[:alpha:]])';
const PACK =
  '(?<![[:alpha:]])(кеса|лименка|тегла|шише|пластично|стаклено|тетрапак|кутија|пакување|рефил|рефус)(?![[:alpha:]])';

/** at least this alike (pg_trgm) and of one brand: the same product in
 *  another size or pack, or its nearest variant (checked on 15,943 products
 *  2026-12-24: about half have one; below it other products start) */
export const SAME_PRODUCT_MIN = 0.5;

/** what a product is, without its brand, size and pack ("НЕСКАФЕ Класик Кеса
 *  150г" -> "класик"): two sizes of one product read the same */
export const similarName = (name: SQL, brand: SQL): SQL => sql`btrim(regexp_replace(regexp_replace(regexp_replace(
  case when starts_with(lower(${name}), lower(${brand})) then substr(lower(${name}), length(${brand}) + 1) else lower(${name}) end,
  ${SIZE}::text, ' ', 'g'), ${PACK}::text, ' ', 'g'), ${'\\s+'}::text, ' ', 'g'))`;
