export interface ISettingsRow {
  label: string;
  /** what it is set to now */
  value?: string;
  onPress: () => void;
}

export interface ISettingsGroupProps {
  title: string;
  rows: ISettingsRow[];
}
