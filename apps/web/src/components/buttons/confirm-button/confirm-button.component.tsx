'use client';

import { useEffect, useState } from 'react';

import { CONFIRM_BUTTON_TIMEOUT_MS } from './confirm-button.constants';
import type { IConfirmButtonProps } from './confirm-button.types';

// a destructive action in two taps, with no browser dialog: the first arms
// it (red, "tap again"), the second does it; it disarms on its own, or when
// focus leaves
export const ConfirmButton = ({ children, confirmLabel, onConfirm, className = '', disabled }: IConfirmButtonProps) => {
  const [isArmed, setIsArmed] = useState(false);

  useEffect(() => {
    if (!isArmed) return;
    const timer = setTimeout(() => setIsArmed(false), CONFIRM_BUTTON_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [isArmed]);

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => {
        if (!isArmed) {
          setIsArmed(true);
          return;
        }
        setIsArmed(false);
        onConfirm();
      }}
      onBlur={() => setIsArmed(false)}
      aria-live="polite"
      className={`rounded-control px-2 py-1 text-sm font-medium focus-visible:outline-2 focus-visible:outline-teal disabled:opacity-50 ${
        isArmed ? 'bg-danger-soft text-danger' : 'text-slate hover:bg-background hover:text-foreground'
      } ${className}`}
    >
      {isArmed ? confirmLabel : children}
    </button>
  );
};
