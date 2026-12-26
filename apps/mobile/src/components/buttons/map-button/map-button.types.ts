export interface IMapButtonProps {
  /** tapped, still finding where the shopper is: a spinner in place of the icon */
  isLoading?: boolean;
  onPress: () => void;
}
