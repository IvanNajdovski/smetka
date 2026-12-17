/** a seasonal collection's slug (/collections/<slug>); the rules that pick
 *  its products live in services/api's landing/collections.constants.ts */
export enum CollectionSlugEnum {
  Posno = 'posno',
  FishFast = 'fish-fast',
  NewYear = 'new-year',
  Valentine = 'valentine',
  Easter = 'easter',
  Halloween = 'halloween',
  Preserves = 'preserves',
  WomensDay = 'womens-day',
  Ramadan = 'ramadan',
  Barbecue = 'bbq',
  Summer = 'summer',
  School = 'school',
  ColdSeason = 'cold-season',
}

/** a text in the site's three languages */
export interface ICollectionText {
  mk: string;
  en: string;
  sq: string;
}

/** a collection as the home strip, the index page and the header show it */
export interface ICollectionSummary {
  slug: CollectionSlugEnum;
  name: ICollectionText;
  /** one line under the name */
  tagline: ICollectionText;
  description: ICollectionText;
  /** in season today */
  active: boolean;
  /** the season it is in (active), else the next one: ISO dates, both included */
  startsOn?: string;
  endsOn?: string;
  /** the season's own name when it has several (the four fasts) */
  season?: ICollectionText;
  /** shown in the site header while in season */
  header: boolean;
  /** released products with a photo and a price today */
  total: number;
  /** the lowest first-class price among them today */
  minPrice?: number;
  /** a few of its products' photos, for the tile */
  previewImages: string[];
}

/** GET /landing/collections: active ones first, then by their next start */
export interface ICollectionList {
  day?: string;
  items: ICollectionSummary[];
}

export interface ICollectionDepartment {
  id: string;
  name: string;
  nameEn?: string;
  nameSq?: string;
  total: number;
}

/** GET /landing/collections/:slug: the page header and its department chips */
export interface ICollectionPage {
  collection: ICollectionSummary;
  departments: ICollectionDepartment[];
  /** the other collections in season, for "Related" */
  related: ICollectionSummary[];
}

/** the admin's view of a collection */
export interface IAdminCollection extends ICollectionSummary {
  /** products the admin added / took out */
  added: number;
  removed: number;
}

export enum AdminCollectionViewEnum {
  /** what the collection shows: the rules' products plus added, minus removed */
  In = 'in',
  Added = 'added',
  Removed = 'removed',
  /** any released product, by search: to add one */
  All = 'all',
}

export interface IAdminCollectionProduct {
  goldProductId: string;
  name: string;
  nameEn?: string;
  imageUrl?: string;
  category?: string;
  department?: string;
  /** the rules pick it */
  byRule: boolean;
  /** the admin's correction: true added, false taken out, undefined none */
  override?: boolean;
  /** shown in the collection now */
  inCollection: boolean;
}
