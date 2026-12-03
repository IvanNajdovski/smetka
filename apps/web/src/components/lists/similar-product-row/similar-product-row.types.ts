export interface ISimilarProductRowProps {
  /** the product whose page this is: left out of the row */
  goldProductId: string;
  /** its subcategory: the row's products */
  categoryId: string;
  /** the subcategory's display name, for the heading */
  categoryName: string;
}
