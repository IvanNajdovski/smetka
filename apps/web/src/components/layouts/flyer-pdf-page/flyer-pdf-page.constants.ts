// a page is drawn when it comes this close to the screen, and its canvas
// emptied again when it leaves it (40 drawn pages at full zoom would hold
// gigabytes of pixels on a phone)
export const FLYER_PAGE_DRAW_MARGIN = '150% 0px';

// the page across the middle of the screen is the "current" one
export const FLYER_PAGE_CURRENT_MARGIN = '-50% 0px -50% 0px';

// Safari refuses canvases above ~16.7M pixels: stay under it
export const FLYER_PAGE_MAX_CANVAS_PIXELS = 16_000_000;

// sharper than the screen on high-density phones costs memory for nothing
export const FLYER_PAGE_MAX_PIXEL_RATIO = 3;
