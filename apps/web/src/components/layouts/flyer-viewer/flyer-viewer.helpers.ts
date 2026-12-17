// A flyer is read like a printed leaflet: on a wide screen the cover stands
// alone, then pages 2-3, 4-5, ... side by side; on a narrow one, one page at
// a time. A "spread" is named by its first page.

/** the spread that shows `page` */
export const spreadStart = (page: number, count: number, isSpread: boolean): number => {
  const clamped = Math.min(Math.max(1, page), Math.max(1, count));
  if (!isSpread || clamped === 1) return clamped;
  return clamped % 2 === 0 ? clamped : clamped - 1;
};

/** the pages a spread shows, left to right */
export const spreadPages = (start: number, count: number, isSpread: boolean): number[] => {
  if (!isSpread || start === 1 || start + 1 > count) return [start];
  return [start, start + 1];
};

/** the next spread's first page, or null at the end */
export const nextSpread = (start: number, count: number, isSpread: boolean): number | null => {
  const next = !isSpread ? start + 1 : start === 1 ? 2 : start + 2;
  return next <= count ? next : null;
};

/** the previous spread's first page, or null at the cover */
export const previousSpread = (start: number, count: number, isSpread: boolean): number | null => {
  if (start <= 1) return null;
  return spreadStart(start - 1, count, isSpread);
};

/** the largest box of the page's shape (height / width) inside width x height */
export const fitPage = (aspect: number, width: number, height: number): { width: number; height: number } => {
  if (width <= 0 || height <= 0) return { width: 0, height: 0 };
  const fitted = Math.min(width, height / aspect);
  return { width: Math.floor(fitted), height: Math.floor(fitted * aspect) };
};

/** "#page-5" in the address opens the flyer there */
export const pageFromHash = (hash: string): number | null => {
  const match = /^#page-(\d{1,4})$/.exec(hash);
  return match ? Number(match[1]) : null;
};

// full screen, read through useSyncExternalStore (false on the server)
export const subscribeFullscreen = (onChange: () => void): (() => void) => {
  document.addEventListener('fullscreenchange', onChange);
  return () => document.removeEventListener('fullscreenchange', onChange);
};
export const subscribeNothing = (): (() => void) => () => {};
export const isFullscreenNow = (): boolean => Boolean(document.fullscreenElement);
export const canGoFullscreen = (): boolean => Boolean(document.fullscreenEnabled);
export const serverFalse = (): boolean => false;

/** keys that flip pages, unless typing in a field or with a modifier held */
export const flipKey = (event: KeyboardEvent): 'next' | 'previous' | 'first' | 'last' | null => {
  if (event.altKey || event.ctrlKey || event.metaKey) return null;
  const target = event.target as HTMLElement | null;
  if (target?.closest('input, textarea, select, [contenteditable="true"]')) return null;
  switch (event.key) {
    case 'ArrowRight':
    case 'PageDown':
      return 'next';
    case 'ArrowLeft':
    case 'PageUp':
      return 'previous';
    case 'Home':
      return 'first';
    case 'End':
      return 'last';
    default:
      return null;
  }
};
