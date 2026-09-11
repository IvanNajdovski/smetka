import { useEffect, useState } from 'react';

// returns a debounced copy of `value` -- the input a caller binds directly
// still updates every keystroke (no typing lag), only the value handed to
// a query hook lags behind by `delayMs`. Real gap found live 2026-09-03:
// the catalog admin's search inputs (main product search, "Attach item"'s
// unmatched-string search) fired a network request per keystroke with no
// debounce at all -- confirmed live, 28 keystrokes produced 56 requests
// (a GET + its CORS preflight each) for one search phrase.
export const useDebounce = <T,>(value: T, delayMs: number): T => {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timeout = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timeout);
  }, [value, delayMs]);

  return debounced;
};
