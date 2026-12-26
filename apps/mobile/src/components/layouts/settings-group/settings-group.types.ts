export interface ISettingsRow {
  label: string;
  /** what it is set to now */
  value?: string;
  /** how many wait to be seen: a red count, none at 0 */
  badge?: number;
  /** left out: the row can't be opened now, drawn gray without the arrow */
  onPress?: () => void;
  /** tapped, still getting what it opens: a spinner in place of the arrow */
  isLoading?: boolean;
}

export interface ISettingsGroupProps {
  title: string;
  rows: ISettingsRow[];
}
