// rate limits (in memory, per process), in a fixed window: per sender
// address and for the whole site
export const LOGIN_ATTEMPTS_PER_WINDOW = 10;
export const LOGIN_ATTEMPTS_SITE_PER_WINDOW = 200;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;

// "forgot password" and "send the confirm email again": per sender address,
// and per email address so nobody can flood someone's inbox
export const EMAIL_REQUESTS_PER_SENDER = 5;
export const EMAIL_REQUESTS_PER_ADDRESS = 3;
export const EMAIL_REQUESTS_SITE_PER_WINDOW = 100;
export const EMAIL_WINDOW_MS = 60 * 60 * 1000;

// sign-ups: each sends a confirm email, so per sender and a site-wide cap
// kept under the mail provider's daily quota (Resend free: 100 a day)
export const SIGNUPS_PER_SENDER = 5;
export const SIGNUPS_SITE_PER_WINDOW = 30;
export const SIGNUP_WINDOW_MS = 60 * 60 * 1000;

// reset and confirm links: tries per sender (guessing a token is hopeless,
// but there's no reason to allow it)
export const TOKEN_ATTEMPTS_PER_WINDOW = 20;

export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
export const VERIFY_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const EMAIL_CHANGE_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

// sessions: the access token is short, the device's refresh token buys the
// next one. A session ends 60 days after its last refresh, and a year after
// sign-in whatever happens.
export const SESSION_IDLE_TTL_MS = 60 * 24 * 60 * 60 * 1000;
export const SESSION_MAX_AGE_DAYS = 365;
// the token a session just replaced, presented again within this window, is
// two tabs or a retried request refreshing at once: refused, but the session
// lives. Later than that, a copy of the token is in use and the session ends.
export const REFRESH_REUSE_GRACE_MS = 60 * 1000;
// refreshes per sender: every device does one every 15 minutes, and many
// share an address behind a router
export const REFRESH_ATTEMPTS_PER_WINDOW = 300;
