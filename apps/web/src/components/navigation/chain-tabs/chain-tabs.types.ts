export interface IChainTab {
  id: string;
  label: string;
  logoUrl?: string;
  /** light ink: the tile uses the dark logo plate */
  logoOnDark?: boolean;
  /** id of the slide element this tab controls */
  panelId: string;
}

export interface IChainTabsProps {
  tabs: IChainTab[];
  selectedIndex: number;
  onSelect: (index: number) => void;
  /** the tab list's accessible name; "Chains" when omitted */
  label?: string;
}
