import { Logger } from '@nestjs/common';
import type { FastifyInstance, FastifyReply } from 'fastify';

import { DailyUsage, usageOf } from './daily-usage.helpers.js';
import type { TrafficStore } from './traffic-store.js';
import type { ITrafficAlert } from './traffic-alert.helpers.js';
import { asnOf } from './network.helpers.js';
import { clientIp, INTERNAL_ONLY, pathOf, TrafficCounter } from './traffic.helpers.js';

const logger = new Logger('Traffic');
const REPORT_EVERY_MS = 60 * 60_000;

const tooMany = (reply: FastifyReply, retryAfterSeconds: number) =>
  reply.code(429).header('retry-after', String(retryAfterSeconds)).send({ statusCode: 429, message: 'Too Many Requests' });

export interface IDailyOptions {
  usage?: DailyUsage;
  /** answer 429 over a daily limit; otherwise only log and alert */
  enforce?: boolean;
  /** the admin's blocks, and the counts Admin > Traffic shows */
  store?: Pick<TrafficStore, 'isBlocked' | 'record'>;
  onCrossed?: (alert: ITrafficAlert) => Promise<void>;
}

// see traffic.helpers.ts and daily-usage.helpers.ts. Logs one line per IP and group the first time it
// goes over its limit in a minute, and every hour the busiest IPs:
// `docker logs smetka-api | grep Traffic` on the NAS.
export const registerTraffic = (fastify: FastifyInstance, counter = new TrafficCounter(), reportEveryMs = REPORT_EVERY_MS, daily: IDailyOptions = {}) => {
  const { usage = new DailyUsage(), enforce = false, store, onCrossed } = daily;
  const warned = new Set<string>();
  let warnedMinute = 0;

  fastify.addHook('onRequest', async (request, reply) => {
    const ip = clientIp(request.headers);
    if (!ip) return; // the site's own server
    const p = pathOf(request.url);
    if (request.method === 'OPTIONS') return;

    const userAgent = String(request.headers['user-agent'] ?? '').slice(0, 120);
    const query = (request.query ?? {}) as Record<string, unknown>;
    const pattern = request.routeOptions.url;
    const route = pattern ? `${request.method} ${pattern}` : '(no such address)';
    const asn = asnOf(request.headers);
    const record = (refused: boolean, usage?: ReturnType<typeof usageOf>) => store?.record({ ip, asn, userAgent, route, refused, usage });

    if (store?.isBlocked(ip, userAgent)) {
      record(true);
      return reply.code(403).send({ statusCode: 403, message: 'Forbidden' });
    }
    if (INTERNAL_ONLY.some((re) => re.test(p))) {
      record(true);
      return reply.code(404).send({ statusCode: 404, message: 'Not Found' });
    }

    const decision = counter.hit(ip, p, request.method, userAgent, query.q);
    if (!decision.allowed) {
      record(true);
      const minute = Math.floor(Date.now() / 60_000);
      if (minute !== warnedMinute) {
        warnedMinute = minute;
        warned.clear();
      }
      const key = `${ip} ${decision.group}`;
      if (!warned.has(key)) {
        warned.add(key);
        logger.warn(`limit: ${ip} over the ${decision.group} limit (${request.method} ${p}) ua="${userAgent}"`);
      }
      return tooMany(reply, decision.retryAfterSeconds);
    }

    const taken = usageOf(pattern, query);
    const today = taken && usage.add(ip, taken.group, taken.units, userAgent);
    if (today?.crossed) {
      logger.warn(`daily limit: ${ip} over ${today.limit} (${taken?.group})${enforce ? ', blocked' : ', log only'} ua="${userAgent}"`);
      void onCrossed?.({ ip, group: taken!.group, decision: today, userAgent, enforced: enforce });
    }
    const refused = Boolean(today?.over && enforce);
    // the request that crosses is counted, so the day shows as over its limit
    record(refused, refused && !today?.crossed ? undefined : taken);
    if (refused) return tooMany(reply, today!.secondsLeft);
  });

  const timer = setInterval(() => {
    const r = counter.report();
    if (!r.requests) return;
    const lines = r.busiest.map(
      (s) => `  ${s.ip} ${s.requests} req${s.blocked ? `, ${s.blocked} blocked` : ''} ${JSON.stringify(s.groups)} ua="${s.userAgent}"`,
    );
    logger.log(`last hour: ${r.requests} requests from ${r.ips} IPs, ${r.blocked} blocked; busiest:\n${lines.join('\n')}`);
    for (const g of usage.report()) {
      const heaviest = g.heaviest.map((v) => `${v.visitor} ${v.used}`).join(', ');
      logger.log(`today ${g.group}: ${g.visitors} visitors, 95% under ${g.p95}, 99% under ${g.p99}, limit ${g.limit}; heaviest: ${heaviest}`);
    }
  }, reportEveryMs);
  timer.unref();
  fastify.addHook('onClose', async () => clearInterval(timer));
};
