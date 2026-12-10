export interface IHeaderSearchProps {
  /** focus the field when it appears (the phone's search row) */
  autoFocus?: boolean;
  /** called after it takes the visitor somewhere (closes the phone's row) */
  onNavigate?: () => void;
  className?: string;
}
