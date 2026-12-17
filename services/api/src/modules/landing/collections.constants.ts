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
  | { kind: 'apostles'; name?: ICollectionText }
  /** one window on given ISO dates (feasts on the lunar Islamic calendar) */
  | { kind: 'dates'; from: string; to: string; name?: ICollectionText };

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

const RAMADAN: ICollectionText = { mk: 'Рамазан', en: 'Ramadan', sq: 'Ramazani' };
const KURBAN: ICollectionText = { mk: 'Курбан Бајрам', en: 'Eid al-Adha', sq: 'Kurban Bajrami' };
/**
 * Ramadan (from 3 days before its first day to 2 days after Ramazan Bajram)
 * and Kurban Bajram (5 days before to 2 after), on the astronomical Umm
 * al-Qura dates; the Islamic Community of North Macedonia may announce them
 * a day apart. Lunar, so listed per year: add the next years before 2031.
 */
const ISLAMIC_FEASTS: TSeasonRule[] = [
  ['2026-02-15', '2026-03-22', RAMADAN],
  ['2026-05-22', '2026-05-29', KURBAN],
  ['2027-02-05', '2027-03-11', RAMADAN],
  ['2027-05-11', '2027-05-18', KURBAN],
  ['2028-01-25', '2028-02-29', RAMADAN],
  ['2028-04-30', '2028-05-07', KURBAN],
  ['2029-01-13', '2029-02-16', RAMADAN],
  ['2029-04-19', '2029-04-26', KURBAN],
  ['2030-01-02', '2030-02-06', RAMADAN],
  ['2030-04-08', '2030-04-15', KURBAN],
].map(([from, to, name]) => ({ kind: 'dates' as const, from: from as string, to: to as string, name: name as ICollectionText }));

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

COLLECTIONS.push(
  {
    slug: CollectionSlugEnum.WomensDay,
    name: { mk: 'Осми март', en: '8 March', sq: '8 Marsi' },
    tagline: { mk: 'Козметика, парфеми и бонбониери', en: 'Cosmetics, perfume and chocolate boxes', sq: 'Kozmetikë, parfume dhe bombonierë' },
    description: {
      mk: 'Подароци за Денот на жената: козметички сетови, парфеми, бонбониери и чоколадни бонбони.',
      en: 'Gifts for Women’s Day: cosmetic sets, perfume, chocolate boxes and chocolates.',
      sq: 'Dhurata për Ditën e Gruas: sete kozmetike, parfume, bombonierë dhe çokollata.',
    },
    seasons: [{ kind: 'fixed', from: [3, 1], to: [3, 8] }],
    header: true,
    rule: `c.name_en in (${list(['Cosmetic Sets', "Women's Perfume", 'Perfumes & eau de toilette', 'Bonbonniere', 'Chocolate candies'])})`,
    lead: `c.name_en in (${list(['Cosmetic Sets', "Women's Perfume"])})`,
  },
  {
    slug: CollectionSlugEnum.Ramadan,
    name: { mk: 'Рамазан и Бајрам', en: 'Ramadan and Bajram', sq: 'Ramazani dhe Bajrami' },
    tagline: { mk: 'Урми, баклава, локум и алва', en: 'Dates, baklava, Turkish delight and halva', sq: 'Hurma, bakllava, llokume dhe hallvë' },
    description: {
      mk: 'За ифтарот и бајрамската трпеза: урми, баклава и тулумби, локум, алва и кори за баклава.',
      en: 'For iftar and the Bajram table: dates, baklava and tulumba, Turkish delight, halva and pastry sheets for baklava.',
      sq: 'Për iftarin dhe tryezën e Bajramit: hurma, bakllava dhe tullumba, llokume, hallvë dhe petë për bakllava.',
    },
    seasons: ISLAMIC_FEASTS,
    header: true,
    rule: `c.name_en in ('Traditional Sweets', 'Turkish Delight and Jelly Candies', 'Halva')
      or (c.name_en = 'Dried fruits' and g.canonical_name ~* '\\m(урм|датул)')
      or (c.name_en = 'Pastry sheets & dough' and g.canonical_name ~* '(баклав|кадаиф)')`,
    lead: `g.canonical_name ~* '\\m(урм|датул|баклав|локум|ратлук)' and c.name_en <> 'Cereal & protein bars'`,
  },
  {
    slug: CollectionSlugEnum.Barbecue,
    name: { mk: 'Скара', en: 'Barbecue', sq: 'Skarë' },
    tagline: { mk: 'Ќебапи, плескавици, колбаси и пиво', en: 'Kebabs, burgers, sausages and beer', sq: 'Qebapë, pleskavica, salsiçe dhe birrë' },
    description: {
      mk: 'За Први мај и летните скари: ќебапи и плескавици, мелено месо, колбаси, пилешки крилца, кечап, сенф и пиво.',
      en: 'For 1 May and summer barbecues: kebabs and burgers, minced meat, sausages, chicken wings, ketchup, mustard and beer.',
      sq: 'Për 1 Majin dhe skarat e verës: qebapë dhe pleskavica, mish i grirë, salsiçe, krahë pule, keçap, mustardë dhe birrë.',
    },
    seasons: [
      { kind: 'fixed', from: [4, 25], to: [5, 3], name: { mk: 'Први мај', en: '1 May', sq: '1 Maji' } },
      { kind: 'fixed', from: [6, 1], to: [8, 31], name: { mk: 'Лето', en: 'Summer', sq: 'Vera' } },
    ],
    header: true,
    rule: `c.name_en in (${list(['Pljeskavicas and Kebabs', 'Minced meat', 'Sausages', 'Chicken Legs and Wings', 'Pork Meat', 'Ketchup', 'Mustard', 'Beer'])})
      or (g.canonical_name ~* '(за скара|за роштил|ќебап|кебап|плескав)' and d.name_en in ('Meat', 'Frozen & Canned Food'))`,
    lead: `c.name_en = 'Pljeskavicas and Kebabs' or (g.canonical_name ~* '(за скара|ќебап|кебап|плескав)' and d.name_en in ('Meat', 'Frozen & Canned Food'))`,
  },
  {
    slug: CollectionSlugEnum.Summer,
    name: { mk: 'Лето', en: 'Summer', sq: 'Vera' },
    tagline: { mk: 'Сладолед, крема за сонце и ладен чај', en: 'Ice cream, sun cream and iced tea', sq: 'Akullore, krem dielli dhe çaj i ftohtë' },
    description: {
      mk: 'За жешките денови и одморот: сладолед, заштита од сонце, ладен чај и средства против комарци.',
      en: 'For hot days and the holidays: ice cream, sun protection, iced tea and mosquito repellent.',
      sq: 'Për ditët e nxehta dhe pushimet: akullore, mbrojtje nga dielli, çaj i ftohtë dhe mjete kundër mushkonjave.',
    },
    seasons: [{ kind: 'fixed', from: [6, 15], to: [8, 31] }],
    header: false,
    rule: `c.name_en in ('Ice Cream', 'Sun care', 'Iced teas', 'Insecticides & mosquito protection')`,
    lead: `c.name_en = 'Ice Cream'`,
  },
  {
    slug: CollectionSlugEnum.School,
    name: { mk: 'Ужина за школо', en: 'School snacks', sq: 'Ushqim për shkollë' },
    tagline: { mk: 'Кроасани, вафли, чоколадни крем и плочки', en: 'Croissants, wafers, spreads and bars', sq: 'Kroasantë, vafera, krem çokollate dhe bare' },
    description: {
      mk: 'За првиот училишен ден и ужината: кроасани и пецива, вафли, чоколадни крем, чоколади и житни плочки.',
      en: 'For the first school day and the lunchbox: croissants and pastries, wafers, chocolate spreads, chocolate bars and cereal bars.',
      sq: 'Për ditën e parë të shkollës dhe drekën: kroasantë dhe pasta, vafera, krem çokollate, çokollata dhe bare drithërash.',
    },
    seasons: [{ kind: 'fixed', from: [8, 25], to: [9, 15] }],
    header: false,
    rule: `c.name_en in (${list(['Croissant', 'Pastries, rolls & doughnuts', 'Wafers', 'Chocolate bars', 'Chocolate & hazelnut spreads', 'Cereal & protein bars'])})`,
    lead: `c.name_en = 'Croissant'`,
  },
  {
    slug: CollectionSlugEnum.ColdSeason,
    name: { mk: 'Сезона на настинки', en: 'Cold season', sq: 'Sezoni i ftohjeve' },
    tagline: { mk: 'Сирупи, чаеви, мед и витамини', en: 'Syrups, teas, honey and vitamins', sq: 'Shurupe, çajra, mjaltë dhe vitamina' },
    description: {
      mk: 'За зимските месеци: сирупи и пастили за грло, билни чаеви, мед и витамин Ц, цинк и додатоци за имунитет.',
      en: 'For the winter months: cough syrups and throat lozenges, herbal teas, honey, and vitamin C, zinc and immune supplements.',
      sq: 'Për muajt e dimrit: shurupe kolle dhe pastiliet e fytit, çajra bimorë, mjaltë, vitaminë C, zink dhe suplemente për imunitetin.',
    },
    seasons: [{ kind: 'fixed', from: [11, 1], to: [3, 15] }],
    header: false,
    rule: `c.name_en in ('Cough syrups & throat lozenges', 'Honey')
      or (c.name_en = 'Vitamins & supplements' and g.canonical_name ~* '(витамин ц|vitamin c|цинк|zinc|ехинац|echinac|витамин д|d3|имун|imun|пропол)')
      or (c.name_en = 'Tea' and g.canonical_name ~* '(камилиц|нане|липа|планинск|ѓумбир|лимон|мед|шипинк|зимск|мајчина душица|жалфиј)')`,
    lead: `c.name_en = 'Cough syrups & throat lozenges'`,
  },
);

export const COLLECTION_BY_SLUG = new Map(COLLECTIONS.map((c) => [c.slug as string, c]));

/** photos on a collection's tile */
export const COLLECTION_PREVIEW_IMAGES = 3;
