export interface IChainTab {
  id: string;
  label: string;
  logoUrl?: string;
  /** light ink: the tile uses the dark logo plate */
  logoOnDark?: boolean;
  /** id of the slide element this tab controls */
  panelId: string;
}

/** the autoplay countdown under the selected tile */
export interface IChainTabsProgress {
  /** changes whenever the timer restarts, so the bar starts over */
  key: number;
  /** time left until the carousel moves on */
  remainingMs: number;
  /** the full interval: the bar starts at 1 - remainingMs / intervalMs */
  intervalMs: number;
  running: boolean;
}

export interface IChainTabsProps {
  tabs: IChainTab[];
  selectedIndex: number;
  onSelect: (index: number) => void;
  /** absent when autoplay is off (reduced motion) */
  progress?: IChainTabsProgress;
  /** the tab list's accessible name; "Chains" when omitted */
  label?: string;
}
