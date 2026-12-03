// Push notifications (docs/tasks/mobile-app.md, step 6)

/** Expo's push service: up to 100 messages a request */
export const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
export const EXPO_PUSH_CHUNK = 100;
export const EXPO_PUSH_TIMEOUT_MS = 15_000;

/** a followed product counts as cheaper when its lowest price fell by both */
export const CHEAPER_MIN_PCT = 3;
export const CHEAPER_MIN_DENARS = 1;
/** the deals' discount band (landing.constants PROMO_DISCOUNT_BAND) */
export const PROMO_MIN_PCT = 10;
export const PROMO_MAX_PCT = 70;

/** the log file in INGEST_LOGS_DIR */
export const PUSH_LOG_FILE = 'push.log';

export type TPushLocale = 'mk' | 'en' | 'sq';

/** the notification's words per language; `{n}` is how many more products */
export const PUSH_TEXTS: Record<
  TPushLocale,
  { title: string; currency: string; at: string; now: string; more: (n: number) => string }
> = {
  mk: { title: 'Поевтино денес за вас', currency: 'ден', at: 'во', now: 'сега', more: (n) => ` и уште ${n}` },
  en: { title: 'Cheaper for you today', currency: 'den', at: 'at', now: 'now', more: (n) => ` and ${n} more` },
  sq: { title: 'Më lirë për ju sot', currency: 'den', at: 'te', now: 'tani', more: (n) => (n === 1 ? ' dhe 1 tjetër' : ` dhe ${n} të tjera`) },
};
