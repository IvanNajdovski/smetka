export interface IUrlQuerySyncProps {
  /** the query parameter to follow, e.g. "q" */
  param: string;
  /** its value ('' when absent), on load and whenever the address changes */
  onChange: (value: string) => void;
}
