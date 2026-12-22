export interface ISimilarProductRowProps {
  /** the product whose page this is: left out of the row */
  goldProductId: string;
  /** the subcategory they share */
  categoryId: string;
  /** the subcategory's display name, for the heading */
  categoryName: string;
}
