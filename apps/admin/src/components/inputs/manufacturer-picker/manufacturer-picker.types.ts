export interface IManufacturerPickerProps {
  brandId: string;
  manufacturerId?: string;
  manufacturerName?: string;
  /** which brand link it edits: the maker (default) or the distributor
   *  (brands.distributor_id, set only when the real maker is known) */
  role?: 'maker' | 'distributor';
}
