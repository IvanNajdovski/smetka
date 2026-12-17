// the zoom buttons step through these (1 = the page fits the column)
export const FLYER_ZOOM_STEPS = [1, 1.5, 2, 3] as const;

// a page at zoom 1 is the column's width, at most this wide (CSS px)
export const FLYER_PAGE_MAX_WIDTH = 880;

// the pdf.js worker scripts/copy-pdfjs-worker.mjs copies into public/
export const flyerWorkerUrl = (version: string): string => `/pdfjs/pdf.worker-${version}.min.mjs`;

// its image decoders (JPEG 2000, JBIG2, colour profiles), copied beside it;
// pdf.js wants the trailing slash
export const flyerWasmUrl = (version: string): string => `/pdfjs/wasm-${version}/`;

export const TOOLBAR_BUTTON_CLASS =
  'flex size-9 items-center justify-center rounded-control border border-line bg-surface text-ink-2 transition-colors hover:border-ink-2/40 hover:text-foreground disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal';
