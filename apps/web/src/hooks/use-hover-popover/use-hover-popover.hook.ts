import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';

/** how long a popover stays after the pointer leaves, so it can move onto it */
export const HOVER_CLOSE_MS = 150;

// the one hover popover open on the page: opening another closes it at once,
// so moving fast from one indicator to the next never leaves two open or
// lets the first one's delayed close fight the second
let closeCurrent: (() => void) | undefined;

// a Headless UI Popover driven by our own state (render its PopoverPanel
// `static`, only while `open`): a mouse opens it on hover and it closes
// HOVER_CLOSE_MS after leaving both button and panel; a tap, a click, Enter
// or Space toggles it, and a touch inside the panel (scrolling it) keeps it; a click outside or Escape closes it. Headless UI's own
// toggle is skipped (preventDefault), since its close() moves focus back to
// the button, which showed the focus ring and closed the next popover
export const useHoverPopover = () => {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  // opened by hovering (a click then pins it rather than closing it)
  const byHover = useRef(false);
  const [open, setOpen] = useState(false);

  const keep = useCallback(() => window.clearTimeout(closeTimer.current), []);
  const hide = useCallback(() => {
    window.clearTimeout(closeTimer.current);
    setOpen(false);
  }, []);
  const show = useCallback(
    (hover: boolean) => {
      keep();
      if (closeCurrent && closeCurrent !== hide) closeCurrent();
      closeCurrent = hide;
      byHover.current = hover;
      setOpen(true);
    },
    [hide, keep],
  );
  const leave = useCallback(() => {
    keep();
    closeTimer.current = window.setTimeout(hide, HOVER_CLOSE_MS);
  }, [hide, keep]);
  const toggle = useCallback(() => {
    if (open && !byHover.current) hide();
    else show(false);
  }, [hide, open, show]);

  // hover is mouse only: a touch fires pointerleave when the finger lifts or
  // starts scrolling, which closed the popover the moment it was touched
  const onMouseLeave = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') leave();
  };
  const button = {
    onPointerEnter: (e: PointerEvent) => {
      if (e.pointerType === 'mouse') show(true);
    },
    onPointerLeave: onMouseLeave,
    onClick: (e: MouseEvent) => {
      e.preventDefault();
      toggle();
    },
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggle();
      } else if (e.key === 'Escape') hide();
    },
  };
  const panel = { ref: panelRef, onPointerEnter: keep, onPointerLeave: onMouseLeave };

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      const target = e.target as Node;
      if (!buttonRef.current?.contains(target) && !panelRef.current?.contains(target)) hide();
    };
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [hide, open]);

  useEffect(
    () => () => {
      window.clearTimeout(closeTimer.current);
      if (closeCurrent === hide) closeCurrent = undefined;
    },
    [hide],
  );

  return { open, buttonRef, button, panel };
};
