export interface ISettingsRow {
  label: string;
  /** what it is set to now */
  value?: string;
  /** left out: the row can't be opened now, drawn gray without the arrow */
  onPress?: () => void;
}

export interface ISettingsGroupProps {
  title: string;
  rows: ISettingsRow[];
}
