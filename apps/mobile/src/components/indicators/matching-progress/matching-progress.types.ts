export interface IMatchingProgressProps {
  label: string;
  /** lines matched so far */
  done: number;
  total: number;
  /** the line being matched, as printed */
  current?: string;
}
