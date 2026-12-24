import type { IDailyDecision, TDailyGroup } from './daily-usage.helpers.js';
import { maskIp } from './daily-usage.helpers.js';

const TIMEOUT_MS = 10_000;
const DAY_MS = 24 * 60 * 60_000;
/** many IPs crossing at once (a copy spread over them) is one event, not 500 messages */
export const MAX_ALERTS_PER_DAY = 10;

export interface ITrafficAlert {
  ip: string;
  group: TDailyGroup;
  decision: IDailyDecision;
  userAgent: string;
  enforced: boolean;
}

/** The webhook is an outside service, so it gets the network only; the full
 *  address is in the API's log. The user agent is the visitor's own text:
 *  only plain characters, so it can't add a link or a mention. */
export const alertText = ({ ip, group, decision, userAgent, enforced }: ITrafficAlert): string => {
  const agent = userAgent.replace(/[^\w .;/()+,-]/g, '').slice(0, 80) || 'none';
  const outcome = enforced ? 'Blocked until midnight UTC.' : 'Not blocked (log only).';
  return `Сметка: possible catalogue copy. ${maskIp(ip)} passed today's ${group} limit (${decision.limit}). ${outcome} Browser: ${agent}. Full address: docker logs smetka-api 2>&1 | grep "daily limit"`;
};

/** posts `{ text }` to `url`, at most MAX_ALERTS_PER_DAY a day; never throws
 *  and never holds up the visitor's request */
export const createAlerter = (url: string | undefined, warn: (message: string) => void, now: () => number = Date.now) => {
  let day = -1;
  let sent = 0;
  return async (alert: ITrafficAlert): Promise<void> => {
    if (!url) return;
    const today = Math.floor(now() / DAY_MS);
    if (today !== day) {
      day = today;
      sent = 0;
    }
    if (sent >= MAX_ALERTS_PER_DAY) return;
    sent += 1;
    const last = sent === MAX_ALERTS_PER_DAY ? ' This is the last alert today; more may be in the log.' : '';
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: alertText(alert) + last }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) warn(`alert webhook answered ${res.status}`);
    } catch (err) {
      warn(`alert webhook failed: ${(err as Error).name}`);
    }
  };
};
