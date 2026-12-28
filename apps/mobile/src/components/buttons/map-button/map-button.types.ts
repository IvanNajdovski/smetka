export interface IMapButtonProps {
  /** tapped, still finding where the shopper is */
  isLoading?: boolean;
  /** whose stores the map shows, for a screen reader; left out: every store nearby */
  chainName?: string;
  onPress: () => void;
}
