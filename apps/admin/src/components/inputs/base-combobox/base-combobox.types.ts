export interface IBaseComboboxOption {
  value: string;
  label: string;
}

// same primitive shape as preprop's apps/web BaseCombobox
// (IBaseComboboxOption { value, label }, ComboboxButton + chevron, CheckIcon
// on the selected option) — but query/onQueryChange are lifted out instead
// of internal useState, and `options` is expected to already be
// server-filtered (no client-side .filter() here). Preprop's version is a
// static-list client-filtered combobox; this repo's first use case
// (searching unmatched raw price_observations strings) can't ship the
// whole list to the client, so the caller owns the query and re-fetches —
// same styling/conventions, different filtering ownership.
export interface IBaseComboboxProps {
  options: IBaseComboboxOption[];
  value: string;
  onChange: (value: string) => void;
  query: string;
  onQueryChange: (query: string) => void;
  id?: string;
  name?: string;
  placeholder?: string;
  invalid?: boolean;
  disabled?: boolean;
  loading?: boolean;
  emptyText?: string;
  autoFocus?: boolean;
}
