/** where a gold product's barcode came from: printed by a chain
 *  (Montenegro) or a Macedonian shop, matched from Serbian/Croatian price
 *  lists, read from the MK GS1 registry, or entered by hand. Only
 *  services/ingest/barcode_sightings.py's promotion adds codes from sightings. See
 *  docs/barcodes-and-product-data.md. */
export enum BarcodeSourceEnum {
  RsMatch = 'rs_match',
  HrMatch = 'hr_match',
  Gs1Mk = 'gs1_mk',
  Manual = 'manual',
  /** printed in a chain's own price list (Montenegro) */
  Chain = 'chain',
  /** printed on a Macedonian shop's product page (paket.mk) */
  Retailer = 'retailer',
  /** printed on the maker's own site */
  Maker = 'maker',
}

/** where a product_data row (nutrition, ingredients, image) came from */
export enum ProductDataSourceEnum {
  OpenFoodFacts = 'open_food_facts',
  Gs1KatalogMk = 'gs1_katalog_mk',
  Manual = 'manual',
}

/** one barcode (GTIN) of a gold product; a product can have several
 *  (country packs, promo packs, repackaging), a barcode belongs to one. */
export interface IGoldProductBarcode {
  id: string;
  goldProductId: string;
  barcode: string;
  source: BarcodeSourceEnum;
  /** the RS/HR listing or registry entry the barcode was matched from */
  matchedFrom?: string;
  confidence?: number;
}

/** product data stored per (barcode, source); nutrients are per 100 g/ml */
export interface IProductData {
  barcode: string;
  source: ProductDataSourceEnum;
  fetchedAt: string;
  sourceLastModified?: string;
  productName?: string;
  brands?: string;
  quantity?: string;
  energyKcal?: number;
  fat?: number;
  saturatedFat?: number;
  carbohydrates?: number;
  sugars?: number;
  fiber?: number;
  proteins?: number;
  salt?: number;
  novaGroup?: number;
  nutriscoreGrade?: string;
  allergens?: string[];
  ingredientsText?: string;
  imageUrl?: string;
}
