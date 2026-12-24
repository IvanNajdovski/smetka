export interface IBrowseLinkButtonProps {
  title: string;
  text: string;
  /** tapped, still getting what it opens: a spinner in place of the arrow */
  isLoading?: boolean;
  onPress: () => void;
}
