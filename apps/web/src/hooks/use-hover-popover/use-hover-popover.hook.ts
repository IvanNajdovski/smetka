import { useRef } from 'react';

/** how long a popover stays after the pointer leaves, so it can move onto it */
export const HOVER_CLOSE_MS = 150;

// opens a Headless UI Popover on hover (by clicking its button, so a tap
// still toggles it on touch) and closes it HOVER_CLOSE_MS after the pointer
// leaves both the button and the panel. Pass the render prop's `open` and
// `close` to `handlers`
export const useHoverPopover = () => {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);

  const handlers = (open: boolean, close: () => void) => {
    const keep = () => window.clearTimeout(closeTimer.current);
    const leave = () => {
      keep();
      closeTimer.current = window.setTimeout(() => close(), HOVER_CLOSE_MS);
    };
    return {
      button: {
        onMouseEnter: () => {
          keep();
          if (!open) buttonRef.current?.click();
        },
        onMouseLeave: leave,
      },
      panel: { onMouseEnter: keep, onMouseLeave: leave },
    };
  };

  return { buttonRef, handlers };
};
