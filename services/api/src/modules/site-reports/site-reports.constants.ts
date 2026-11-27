/** reports one address may send per window (a soft limit: the proxy's
 *  x-forwarded-for can be spoofed; nothing about the sender is stored) */
export const REPORTS_PER_WINDOW = 10;
export const REPORT_WINDOW_MS = 10 * 60 * 1000;
/** reports the whole site takes per window, whoever sends them */
export const REPORTS_SITE_PER_WINDOW = 300;
