import { CollectionSlugEnum, type ICollectionText } from '@smetka/shared-types';

/**
 * When a collection is in season. Dates are the civil (Gregorian) calendar;
 * the Macedonian Orthodox Church keeps the old calendar, so its fasts are
 * already shifted here (Christmas fast 28 Nov - 6 Jan, Petrovden 12 July,
 * Dormition 28 Aug). `easter` counts days from Orthodox Easter Sunday.
 */
export type TSeasonRule =
  | { kind: 'fixed'; from: [number, number]; to: [number, number]; name?: ICollectionText }
  | { kind: 'easter'; from: number; to: number; name?: ICollectionText }
  /** the Apostles' fast: the Monday after All Saints' Sunday (Easter + 57) to 11 July; some years it has no days */
  | { kind: 'apostles'; name?: ICollectionText };

export interface ICollectionDefinition {
  slug: CollectionSlugEnum;
  name: ICollectionText;
  tagline: ICollectionText;
  description: ICollectionText;
  seasons: TSeasonRule[];
  /** shown as a link in the site header while in season */
  header: boolean;
  /**
   * Which gold products the rule picks, as a condition over `g`
   * (gold_products), `c` (its category), `d` (its department) and `dd`
   * (gold_product_dietary, may be null). Plain SQL text with no user input.
   * The admin's corrections (collection_products) add to it and take out.
   */
  rule: string;
  /** what the collection is named for, shown first (its tile's photos too):
   *  a condition over `g` and `c` like `rule`. Without it the usual order
   *  (promotions, widely sold) */
  lead?: string;
}

const CHRISTMAS_FAST: ICollectionText = { mk: 'Божиќен пост', en: 'Christmas fast', sq: 'Agjërimi i Krishtlindjes' };
const GREAT_LENT: ICollectionText = { mk: 'Велигденски пост', en: 'Great Lent', sq: 'Agjërimi i Madh' };
const APOSTLES_FAST: ICollectionText = { mk: 'Петровски пост', en: "Apostles' fast", sq: 'Agjërimi i Apostujve' };
const DORMITION_FAST: ICollectionText = { mk: 'Богородичен пост', en: 'Dormition fast', sq: 'Agjërimi i Zonjës' };

/** the four Orthodox fasts, as the Macedonian church keeps them */
const FASTS: TSeasonRule[] = [
  { kind: 'fixed', from: [11, 28], to: [1, 6], name: CHRISTMAS_FAST },
  { kind: 'easter', from: -48, to: -1, name: GREAT_LENT },
  { kind: 'apostles', name: APOSTLES_FAST },
  { kind: 'fixed', from: [8, 14], to: [8, 27], name: DORMITION_FAST },
];

/** departments the fasting collections never take from: not food, drinks
 *  (water and juice would swamp it), and meat, fish and dairy themselves */
const NOT_FASTING_FOOD = [
  'Personal Care & Cosmetics',
  'Household & Cleaning Products',
  'Health',
  'Baby Products',
  'Electronics & Appliances',
  'Pet Products',
  'Tobacco Products',
  'Beverages',
  'Alcoholic Beverages',
  'Coffee & Tea',
  'Meat',
  'Fish & Seafood',
];

const list = (names: string[]) => names.map((n) => `'${n.replace(/'/g, "''")}'`).join(', ');

/**
 * Posno: only what is known to be free of meat, dairy and eggs (all three
 * known, never guessed) and not fish, or what the maker calls посно. An
 * unknown product stays out (user rule: never guess "посно").
 */
/** a name that says meat, fish, cheese or eggs keeps a product out of
 *  Posno whatever its diet facts say (they called peppers stuffed with
 *  cheese dairy-free), unless the name also says it's a plant version */
const ANIMAL_WORDS = '(сирењ|урда|во крема|грил смес|ќебап|кебап|плескав|пљеск|кашкавал|павлак|кајмак|путер|млеко|млечн|јајц|месо|месн|шунк|салам|кобас|сланин|пилешк|свинск|говедск|телешк|туна|риба|рибн|сардин|скуша)';
const PLANT_WORDS = '(посн|растителн|веге|веган|соја|соино|од овес|од ориз|од бадем)';

const POSNO_RULE = `d.name_en not in (${list(NOT_FASTING_FOOD)})
  and (g.canonical_name !~* '${ANIMAL_WORDS}' or g.canonical_name ~* '${PLANT_WORDS}')
  and ((dd.contains_meat = false and dd.contains_dairy = false and dd.contains_egg = false
        and dd.contains_fish is not true)
       or (g.canonical_name ~* 'посн' and coalesce(dd.contains_meat, false) = false
           and coalesce(dd.contains_dairy, false) = false and coalesce(dd.contains_egg, false) = false))`;

const FISH_CATEGORIES = ['Fish', 'Seafood', 'Salmon', 'Tuna', 'Canned Fish', 'Frozen fish & seafood'];

export const COLLECTIONS: ICollectionDefinition[] = [
  {
    slug: CollectionSlugEnum.Posno,
    name: { mk: 'Посно', en: 'Fasting food', sq: 'Ushqim agjërimi' },
    tagline: { mk: 'Без месо, млеко и јајца', en: 'No meat, dairy or eggs', sq: 'Pa mish, qumësht dhe vezë' },
    description: {
      mk: 'Производи без месо, млеко и јајца, за постите: Божиќниот, Велигденскиот, Петровскиот и Богородичниот. Рибата е во посебна колекција, за деновите кога е дозволена.',
      en: 'Products with no meat, dairy or eggs, for the Orthodox fasts: Christmas, Great Lent, the Apostles’ and the Dormition fast. Fish has its own collection, for the days it is allowed.',
      sq: 'Produkte pa mish, qumësht dhe vezë, për agjërimet ortodokse: të Krishtlindjes, të Madhin, të Apostujve dhe të Zonjës. Peshku ka koleksionin e vet, për ditët kur lejohet.',
    },
    seasons: FASTS,
    header: true,
    rule: POSNO_RULE,
  },
  {
    slug: CollectionSlugEnum.FishFast,
    name: { mk: 'Риба за пост', en: 'Fish for the fast', sq: 'Peshk për agjërim' },
    tagline: { mk: 'Туна, сардини, скуша и замрзната риба', en: 'Tuna, sardines, mackerel and frozen fish', sq: 'Ton, sardele, skumbri dhe peshk i ngrirë' },
    description: {
      mk: 'Риба и морска храна за посните денови кога е дозволена риба: конзервирана, замрзната и свежа.',
      en: 'Fish and seafood for the fasting days when fish is allowed: tinned, frozen and fresh.',
      sq: 'Peshk dhe fruta deti për ditët e agjërimit kur lejohet peshku: në konservë, të ngrirë dhe të freskët.',
    },
    seasons: FASTS,
    header: false,
    rule: `(c.name_en in (${list(FISH_CATEGORIES)}) or d.name_en = 'Fish & Seafood') and dd.contains_meat is not true`,
  },
  {
    slug: CollectionSlugEnum.NewYear,
    name: { mk: 'Новогодишни пакетчиња', en: 'New Year gift packs', sq: 'Pako për Vitin e Ri' },
    tagline: { mk: 'Пакетчиња, бонбониери и пенливо вино', en: 'Gift packs, chocolate boxes and sparkling wine', sq: 'Pako dhuratash, bombonierë dhe verë me gaz' },
    description: {
      mk: 'Новогодишни пакетчиња за деца, бонбониери, празнични слатки и пенливо вино за дочекот.',
      en: 'New Year gift packs for children, chocolate boxes, festive sweets and sparkling wine for the night.',
      sq: 'Pako dhuratash të Vitit të Ri për fëmijë, bombonierë, ëmbëlsira festive dhe verë me gaz për natën.',
    },
    seasons: [{ kind: 'fixed', from: [12, 1], to: [1, 14] }],
    header: true,
    rule: `c.name_en in ('New Year gift packs', 'Seasonal sweets and chocolates', 'Sparkling wine & champagne', 'Bonbonniere')
      or (g.canonical_name ~* '(новогод|божиќ|дедо мраз)' and d.name_en = 'Sweets & Desserts')`,
    lead: `c.name_en = 'New Year gift packs' or g.canonical_name ~* 'новогод'`,
  },
  {
    slug: CollectionSlugEnum.Valentine,
    name: { mk: 'Трифундан и Валентин', en: 'St Tryphon and Valentine’s', sq: 'Shën Trifoni dhe Shën Valentini' },
    tagline: { mk: 'Вино, чоколади и бонбониери', en: 'Wine, chocolates and chocolate boxes', sq: 'Verë, çokollata dhe bombonierë' },
    description: {
      mk: 'На 14 февруари: вино за Свети Трифун, заштитникот на лозарите, и чоколади и бонбониери за Свети Валентин.',
      en: 'On 14 February: wine for St Tryphon, the patron of winegrowers, and chocolates for Valentine’s Day.',
      sq: 'Më 14 shkurt: verë për Shën Trifonin, mbrojtësin e vreshtarëve, dhe çokollata për Shën Valentinin.',
    },
    seasons: [{ kind: 'fixed', from: [2, 1], to: [2, 14] }],
    header: true,
    rule: `c.name_en in ('Red wine', 'White Wine', 'Rosé wine', 'Wine', 'Sparkling wine & champagne', 'Bonbonniere', 'Chocolate candies')`,
  },
  {
    slug: CollectionSlugEnum.Easter,
    name: { mk: 'Велигден', en: 'Easter', sq: 'Pashkët' },
    tagline: { mk: 'Бои за јајца, јајца и јагнешко', en: 'Egg dyes, eggs and lamb', sq: 'Bojëra vezësh, vezë dhe qengj' },
    description: {
      mk: 'Сè за Велигден: бои и налепници за јајца, јајца, јагнешко месо и слатки за трпезата.',
      en: 'Everything for Easter: egg dyes and stickers, eggs, lamb and sweets for the table.',
      sq: 'Gjithçka për Pashkët: bojëra dhe ngjitëse për vezë, vezë, mish qengji dhe ëmbëlsira për tryezën.',
    },
    seasons: [{ kind: 'easter', from: -14, to: 1 }],
    header: true,
    rule: `c.name_en in ('Egg dyes', 'Eggs', 'Lamb & other meat') or g.canonical_name ~* '(велигд|козунак)'`,
    lead: `c.name_en = 'Egg dyes' or g.canonical_name ~* 'велигд'`,
  },
  {
    slug: CollectionSlugEnum.Halloween,
    name: { mk: 'Ноќ на вештерките', en: 'Halloween', sq: 'Halloween' },
    tagline: { mk: 'Бонбони за ноќта', en: 'Sweets for the night', sq: 'Karamele për natën' },
    description: {
      mk: 'Бонбони, лижавчиња и желе-бонбони за Ноќта на вештерките.',
      en: 'Sweets, lollipops and gummies for Halloween.',
      sq: 'Karamele, lëpirëse dhe xhelatina për Halloween.',
    },
    seasons: [{ kind: 'fixed', from: [10, 17], to: [10, 31] }],
    header: true,
    rule: `c.name_en in ('Gummy & soft candies', 'Lollipops', 'Hard candies & caramels', 'Candy with toy')
      or g.canonical_name ~* '(halloween|хелоуин|ноќ на вештерки)'`,
  },
  {
    slug: CollectionSlugEnum.Preserves,
    name: { mk: 'Зимница', en: 'Winter preserves', sq: 'Dimërore' },
    tagline: { mk: 'Оцет, конзерванси и шеќер за зимницата', en: 'Vinegar, preservatives and sugar for preserving', sq: 'Uthull, konservues dhe sheqer për dimërore' },
    description: {
      mk: 'За ајвар, туршија и слатко: оцет и киселина, конзерванси, шеќер и готова туршија.',
      en: 'For ajvar, pickles and jams: vinegar and citric acid, preservatives, sugar and ready pickles.',
      sq: 'Për ajvar, turshi dhe reçel: uthull dhe acid, konservues, sheqer dhe turshi të gatshme.',
    },
    seasons: [{ kind: 'fixed', from: [8, 25], to: [10, 31] }],
    header: false,
    rule: `c.name_en in ('Vinegar & Acid', 'Pickles', 'Sugar')
      or (g.canonical_name ~* '(конзерванс|салицил|зимниц)' and d.name_en in ('Spices & Condiments', 'Frozen & Canned Food'))`,
  },
];

export const COLLECTION_BY_SLUG = new Map(COLLECTIONS.map((c) => [c.slug as string, c]));

/** photos on a collection's tile */
export const COLLECTION_PREVIEW_IMAGES = 3;
