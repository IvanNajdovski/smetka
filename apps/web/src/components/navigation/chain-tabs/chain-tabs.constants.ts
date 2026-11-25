export const TILE_CLASS =
  'relative flex h-14 w-24 shrink-0 items-center justify-center overflow-hidden rounded-control border px-3 py-2 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal sm:h-16 sm:w-28';

export const ARROW_CLASS =
  'flex size-10 shrink-0 items-center justify-center rounded-control border border-line bg-surface text-ink-2 transition-colors hover:border-ink-2/40 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal disabled:pointer-events-none disabled:opacity-30';

// an arrow scrolls the tiles by this share of their visible width
export const SCROLL_STEP_SHARE = 0.7;
// the tiles count as scrolled to an end within this many pixels
export const SCROLL_EDGE_PX = 2;
