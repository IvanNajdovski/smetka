export interface IRunsDayBoardProps {
  /** YYYY-MM-DD (Skopje); today when left out */
  day?: string;
  onDayChange: (day: string | undefined) => void;
  /** the chain the lists below are filtered to, marked on the board */
  chain?: string;
  /** a chain's name clicked: filter the lists below to it (again: clear) */
  onPickChain: (chain: string | undefined) => void;
}
