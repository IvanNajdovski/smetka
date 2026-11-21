export interface IChainTab {
  id: string;
  label: string;
  /** id of the slide element this tab controls */
  panelId: string;
}

export interface IChainTabsProps {
  tabs: IChainTab[];
  selectedIndex: number;
  onSelect: (index: number) => void;
}
