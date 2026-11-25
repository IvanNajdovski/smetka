import type { IReceiptLine } from './receipt-reading-loader.types';

// The receipt mark (same shapes as apps/web and the coming-soon page),
// in a 48x64 viewBox.
export const RECEIPT_PAPER_PATH =
  'M9 9 Q9 6 12 6 H36 Q39 6 39 9 V56 L34 59.2 L29 56 L24 59.2 L19 56 L14 59.2 L9 56 Z';

/** One sweep of the band, top to bottom, plus a short pause. */
export const SCAN_LOOP_MS = 2600;
/** How far the band travels down the receipt, in viewBox units. */
export const SCAN_TRAVEL = 46;
/** The band moves during the first 70% of the loop; the rest is the pause. */
export const SCAN_MOVE_END = 0.7;
export const SCAN_BAND_HEIGHT = 8;
export const SCAN_BAND_START_Y = 2;

/** Lines rest dimmed, light up when the band passes, then fade back. */
export const LINE_DIM_OPACITY = 0.3;
export const LINE_RISE = 0.04;
export const LINE_FADE = 0.31;

export const RECEIPT_LINES: IReceiptLine[] = [
  { d: 'M15 16H33', token: 'foreground', strokeWidth: 3, litAt: 0.09 },
  { d: 'M15 23H28', token: 'foreground', strokeWidth: 3, litAt: 0.2 },
  { d: 'M15 30H31', token: 'foreground', strokeWidth: 3, litAt: 0.31 },
  { d: 'M15 37.5h18', token: 'slate', strokeWidth: 1.4, strokeDasharray: '1.6 1.6', litAt: 0.43 },
  { d: 'M15 45H33', token: 'teal', strokeWidth: 3.6, litAt: 0.54 },
];
