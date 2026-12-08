// items rendered past each edge of the screen, so a fast scroll never shows a blank
export const WINDOW_VIRTUAL_OVERSCAN = 2;
// what the server renders before the browser knows the window: the first items
export const WINDOW_VIRTUAL_SSR_RECT = { width: 1200, height: 1200 };
