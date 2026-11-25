export const APP_LOGO_PAPER_PATH =
  'M9 9 Q9 6 12 6 H36 Q39 6 39 9 V56 L34 59.2 L29 56 L24 59.2 L19 56 L14 59.2 L9 56 Z';

// Item lines, top to bottom; drawn separately so the animated logo can
// light them one after another as the scan band passes (app-logo-* in globals.css).
export const APP_LOGO_ROWS = ['M15 16H33', 'M15 23H28', 'M15 30H31'] as const;
