// the zoom steps (1 = the spread fits the stage); double-click toggles 1 <-> 2
export const FLYER_ZOOM_STEPS = [1, 1.5, 2, 3] as const;
export const FLYER_DOUBLE_CLICK_ZOOM_INDEX = 2;

// two pages side by side only on a stage at least this wide (CSS px) and
// wider than tall; below it, one page at a time
export const FLYER_SPREAD_MIN_WIDTH = 760;

// the gap between the two pages of a spread, and the stage's padding (CSS px)
export const FLYER_SPREAD_GAP = 4;
export const FLYER_STAGE_PADDING = 16;

// a horizontal swipe longer than this flips the page (CSS px)
export const FLYER_SWIPE_MIN_PX = 50;

// the thumbnail strip's pages (CSS px)
export const FLYER_THUMB_WIDTH = 56;

// pdf.js reads the file in parts of this size (the first page of a 28 MB
// catalog then needs ~2 MB, not the whole file)
export const FLYER_RANGE_CHUNK_BYTES = 1024 * 1024;

// the pdf.js worker scripts/copy-pdfjs-worker.mjs copies into public/
export const flyerWorkerUrl = (version: string): string => `/pdfjs/pdf.worker-${version}.min.mjs`;

// its image decoders (JPEG 2000, JBIG2, colour profiles), copied beside it;
// pdf.js wants the trailing slash
export const flyerWasmUrl = (version: string): string => `/pdfjs/wasm-${version}/`;

// buttons on the dark stage (ink stays dark in both themes, paper light)
export const STAGE_BUTTON_CLASS =
  'flex size-9 items-center justify-center rounded-control border border-paper/20 text-paper/80 transition-colors hover:border-paper/50 hover:text-paper disabled:pointer-events-none disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal';

export const FLIP_BUTTON_CLASS =
  'absolute top-1/2 z-10 flex size-11 -translate-y-1/2 items-center justify-center rounded-control bg-ink/70 text-paper shadow-lg ring-1 ring-paper/20 backdrop-blur transition-colors hover:bg-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal';
