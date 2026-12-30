import type { CompanyKindEnum } from './brand';
import type { IStoreOpenDay } from './shop-plan';
import type { IChainFlyer, ILandingBrandRef, ILandingDepartmentRef, ILandingChainRef, ILandingHighlight, ILandingOffer, ILandingSlide } from './landing';

/** a manufacturer as the public brand and product pages show it */
export interface ICatalogManufacturer {
  id: string;
  name: string;
  nameEn?: string;
  /** a distributor is shown as "Distributor", not "Made by"; unset until reviewed */
  kind?: CompanyKindEnum;
  country?: string;
  logoUrl?: string;
  /** light ink on transparency: show it on the dark logo plate */
  logoOnDark?: boolean;
  websiteUrl?: string;
  /** LLM-written from the maker's own site, in English; often still missing */
  description?: string;
  /** `description` translated (manufacturer_translations), when there is one */
  descriptionMk?: string;
  descriptionSq?: string;
  /** a few of the company's brands with released products, most products
   *  first (brand and product pages only) */
  brands?: ILandingBrandRef[];
}

/** a brand as the public pages show it */
export interface ICatalogBrand {
  id: string;
  name: string;
  nameEn?: string;
  logoUrl?: string;
  /** light ink on transparency: show it on the dark logo plate */
  logoOnDark?: boolean;
  imageUrl?: string;
  websiteUrl?: string;
  /** in English */
  description?: string;
  /** `description` translated (brand_translations), when there is one */
  descriptionMk?: string;
  descriptionSq?: string;
  manufacturer?: ICatalogManufacturer;
  /** the brand's distributor in North Macedonia, when known */
  distributor?: ICatalogManufacturer;
  /** the chain whose own label this is */
  privateLabelChain?: ILandingChainRef;
}

export interface ICatalogCategoryCount {
  id: string;
  name: string;
  nameEn?: string;
  /** Albanian (category_translations), when there is one */
  nameSq?: string;
  /** its department (the parent category), when it has one */
  parentId?: string;
  productCount: number;
}

/** GET /landing/brands/:id: the brand page's header and its similar brands;
 *  the products come from GET /landing/products?brandId= */
export interface IBrandPage {
  brand: ICatalogBrand;
  /** the brand's subcategories with products priced on the latest day (what
   *  the compare list shows), most products first */
  categories: ICatalogCategoryCount[];
  /** its products priced on the latest day; 0 doesn't mean it has none (`showcase`) */
  productCount: number;
  /** chains selling at least one of them */
  chainCount: number;
  /** up to 5 of them for the header, most widely sold, one per subcategory first */
  showcase: { id: string; name: string; nameEn?: string; imageUrl: string }[];
  /** brands with products in the same subcategories, most overlap first */
  similarBrands: ILandingBrandRef[];
}

/** a brand on the company page, with its products priced on the latest day */
export interface ICompanyBrand extends ILandingBrandRef {
  productCount: number;
}

/** one company on GET /landing/companies */
export interface ICompanyDirectoryItem {
  id: string;
  name: string;
  nameEn?: string;
  nameSq?: string;
  kind?: CompanyKindEnum;
  country?: string;
  logoUrl?: string;
  /** light ink on transparency: show it on the dark logo plate (set by the API's logo-tone interceptor) */
  logoOnDark?: boolean;
  /** brands it makes or distributes in North Macedonia with a product on the site */
  brandCount: number;
  /** products priced on the latest day across those brands */
  productCount: number;
  /** the English description and its translations, when written */
  description?: string;
  descriptionMk?: string;
  descriptionSq?: string;
  /** up to 6 of those brands, most products first (in the department when one is picked) */
  topBrands: ILandingBrandRef[];
}

/** GET /landing/companies: every company with a page, most products first */
export interface ICompanyDirectory {
  items: ICompanyDirectoryItem[];
  total: number;
  page: number;
  pageSize: number;
  /** the filter chips: departments with companies, each with how many match the search and the picked country (0 included) */
  departments: (ILandingDepartmentRef & { companyCount: number })[];
  /** the filter chips: countries (English names), most companies first, each with how many match the search and the picked department (0 included) */
  countries: { country: string; companyCount: number }[];
}

/** GET /landing/companies/:id: the company page's header, its brands and
 *  the department chips; deals come from .../deals, products from
 *  GET /landing/products?companyId= */
export interface ICompanyPage {
  /** name (Macedonian), nameEn, nameSq (manufacturer_translations), kind,
   *  country, website, logo and description */
  company: ICatalogManufacturer & { nameSq?: string };
  /** brands it makes (brands.manufacturer_id), most products first; own
   *  labels left out */
  madeBrands: ICompanyBrand[];
  /** brands it distributes in North Macedonia (brand_distributors, MK) */
  distributedBrands: ICompanyBrand[];
  /** the departments of those brands' products priced on the latest day, most products first */
  departments: (ILandingDepartmentRef & { productCount: number })[];
  /** products priced on the latest day across those brands */
  productCount: number;
}

/** posno: strict = no meat, fish, dairy, egg or oil; fish_oil = fish and
 *  oil allowed; no = not posno; null = unknown */
export type TPosno = 'strict' | 'fish_oil' | 'no' | null;

/** diet and processing facts; every flag: null/undefined = unknown, never "no" */
export interface IProductDietary {
  containsMeat?: boolean;
  containsPork?: boolean;
  containsFish?: boolean;
  containsDairy?: boolean;
  containsEgg?: boolean;
  containsAlcohol?: boolean;
  halalCertified?: boolean;
  kosherCertified?: boolean;
  isVegan?: boolean;
  isVegetarian?: boolean;
  posno: TPosno;
  /** EU-14 keys (gluten, milk, eggs, ...) */
  allergens?: string[];
  /** true: `allergens` is the full declaration */
  allergensComplete: boolean;
  allergenTraces?: string[];
  /** E-numbers, e.g. E330, E471 */
  additives?: string[];
  /** NOVA 1-4, unprocessed to ultra-processed */
  novaGroup?: number;
  nutriScore?: string;
}

/** per 100 g/ml */
export interface IProductNutrition {
  energyKcal?: number;
  fat?: number;
  saturatedFat?: number;
  carbohydrates?: number;
  sugars?: number;
  fiber?: number;
  proteins?: number;
  salt?: number;
}

/** GET /landing/products/:id: one released product */
/** where a merged-away product's page went: the public product its listings
 *  moved to (GET /landing/products/:id/redirect) */
export interface IProductRedirect {
  goldProductId: string;
}

/** a chain's web shop; a delivery term we don't know is absent */
export interface IOnlineShop {
  url: string;
  /** denars */
  freeDeliveryFrom?: number;
  deliveryFee?: number;
  /** the smallest order the shop delivers, in denars */
  minOrder?: number;
  /** working days */
  deliveryDays?: { min: number; max: number };
  termsUrl?: string;
}

/** a product's price in a chain's web shop, in stock there: beside the store
 *  prices, never in them (no "cheapest", market price or shopping plan) */
export interface IOnlineOffer {
  chain: ILandingChainRef;
  price: number;
  regularPrice?: number;
  /** the product's page in the shop */
  url: string;
  shop: IOnlineShop;
}

export interface IProductPage {
  goldProductId: string;
  name: string;
  nameEn?: string;
  imageUrls: string[];
  /** what each image shows (from a photo review), same order as
   *  `imageUrls`; null when unlabelled. The page's alt text for photos
   *  after the first */
  imageAlts?: (string | null)[];
  /** e.g. "500 g", "6 x 1.5 l" (English units; the web formats `size` per locale) */
  sizeLabel?: string;
  /** size_value per item, its unit (g, ml, count...) and the pack count */
  size?: { value: number; unit: string; packageSize: number };
  category?: { id: string; name: string; nameEn?: string; nameSq?: string };
  department?: { id: string; name: string; nameEn?: string; nameSq?: string };
  brand?: ICatalogBrand;
  day?: string;
  /** every chain selling it that day, cheapest first */
  offers: ILandingOffer[];
  /** web shops that have it in stock, cheapest first; absent when none */
  onlineOffers?: IOnlineOffer[];
  /** the median price across those chains */
  marketPrice?: number;
  dietary?: IProductDietary;
  ingredients?: { text: string; lang?: string };
  nutrition?: IProductNutrition;
  /** shown under the data when any of it came from Open Food Facts (ODbL) */
  dataCredit?: string;
  /** a pack's or set's contents, in the seller's order (gold_pack_items) */
  packContents?: IProductPackItem[];
  /** a set or pack: full details (description, maker) of its linked parts' brands, contents order,
   *  each once; the page's "About the brand" shows one block per brand, else `brand` alone */
  partBrands?: ICatalogBrand[];
  /** 'bundle': several products sold together (a set), 'gift': one product
   *  with a free extra; else a pack (New Year packs) or a plain product */
  setKind?: 'gift' | 'bundle';
  /** the packs that hold this product */
  inPacks?: IProductPackRef[];
}

/** one contents line of a pack; `product` only when that product has a public page */
export interface IProductPackItem {
  label: string;
  quantity: number;
  product?: IProductPackRef;
  /** Lowest confirmed price for one separately sold item across enabled chains on the page's pricing day. */
  unitPrice?: number;
}

export interface IProductPackRef {
  id: string;
  name: string;
  nameEn?: string;
  imageUrl?: string;
  brand?: ILandingBrandRef;
}

/** every public page, for the web's sitemap.xml */
export interface ISitemapEntries {
  /** released gold products with an image (what /products/[id] serves) */
  products: string[];
  /** each of those products' main photo URL, by product id, for the
   *  sitemap's image entries (optional: an older API leaves it out) */
  productImages?: Record<string, string>;
  /** brands with at least one of those products */
  brands: string[];
  /** companies making or distributing (MK) one of those brands
   *  (optional: an older API leaves it out) */
  companies?: string[];
  /** enabled chains' slugs */
  chains: string[];
}

/** one store on the chain page's map */
export interface IChainStore {
  id: string;
  name: string;
  address?: string;
  city?: string;
  lat?: number;
  lng?: number;
  /** geocoded from a neighbourhood or town, not a street (geocode_confidence < 0.9) */
  approximate: boolean;
  /** /landing/chains only: today and the days until it next opens (Skopje);
   *  a day nothing is known about is left out */
  openDays?: IStoreOpenDay[];
  /** /landing/chains only: closed for a while (renovation), whatever its hours say */
  isTemporarilyClosed?: boolean;
}

/** the public chain page: the chain, its home-hero highlights and flyers, and its stores */
export interface IChainPage {
  chain: ILandingSlide['chain'];
  /** the day the highlights are from (YYYY-MM-DD) */
  day?: string;
  highlights: ILandingHighlight[];
  flyers: IChainFlyer[];
  /** its price level and this week's shelf price moves (as on its hero slide) */
  priceLevel?: ILandingSlide['priceLevel'];
  priceMoves?: ILandingSlide['priceMoves'];
  stores: IChainStore[];
  /** towns with a store, most stores first */
  cities: { city: string; count: number }[];
  /** its web shop, when it has one we know */
  onlineShop?: IOnlineShop;
}
