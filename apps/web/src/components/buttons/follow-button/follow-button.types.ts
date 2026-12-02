export interface IFollowButtonProps {
  goldProductId: string;
  /** the product's name, for the button's label */
  name: string;
  /** `photo` (default): white heart on a dark chip, over a product photo; `plain`: a bare heart for list rows; `card`: plain below `sm`, photo from `sm` up (the product card) */
  tone?: 'photo' | 'plain' | 'card';
  className?: string;
}
