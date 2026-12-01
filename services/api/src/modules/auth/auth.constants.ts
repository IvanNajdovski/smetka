// login rate limit (in memory, per process): per address, and for the whole
// site, in a fixed window
export const LOGIN_ATTEMPTS_PER_WINDOW = 10;
export const LOGIN_ATTEMPTS_SITE_PER_WINDOW = 200;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
