import { Logger } from '@nestjs/common';
import type { FastifyInstance } from 'fastify';

import { DailyUsage, usageOf } from './daily-usage.helpers.js';
import type { ITrafficAlert } from './traffic-alert.helpers.js';
import { clientIp, INTERNAL_ONLY, pathOf, TrafficCounter } from './traffic.helpers.js';

const logger = new Logger('Traffic');
const REPORT_EVERY_MS = 60 * 60_000;

export interface IDailyOptions {
  usage?: DailyUsage;
  /** answer 429 over a daily limit; otherwise only log and alert */
  enforce?: boolean;
  onCrossed?: (alert: ITrafficAlert) => Promise<void>;
}

// see traffic.helpers.ts and daily-usage.helpers.ts. Logs one line per IP and group the first time it
// goes over its limit in a minute, and every hour the busiest IPs:
// `docker logs smetka-api | grep Traffic` on the NAS.
export const registerTraffic = (fastify: FastifyInstance, counter = new TrafficCounter(), reportEveryMs = REPORT_EVERY_MS, daily: IDailyOptions = {}) => {
  const { usage = new DailyUsage(), enforce = false, onCrossed } = daily;
  const warned = new Set<string>();
  let warnedMinute = 0;

  fastify.addHook('onRequest', async (request, reply) => {
    const ip = clientIp(request.headers);
    if (!ip) return; // the site's own server
    const p = pathOf(request.url);
    if (INTERNAL_ONLY.some((re) => re.test(p))) {
      return reply.code(404).send({ statusCode: 404, message: 'Not Found' });
    }
    if (request.method === 'OPTIONS') return;

    const userAgent = String(request.headers['user-agent'] ?? '').slice(0, 120);
    const decision = counter.hit(ip, p, request.method, userAgent, (request.query as { q?: unknown } | undefined)?.q);
    if (decision.allowed) {
      const taken = usageOf(request.routeOptions.url, request.query as Record<string, unknown>);
      if (!taken) return;
      const today = usage.add(ip, taken.group, taken.units, userAgent);
      if (today.crossed) {
        logger.warn(`daily limit: ${ip} over ${today.limit} (${taken.group})${enforce ? ', blocked' : ', log only'} ua="${userAgent}"`);
        void onCrossed?.({ ip, group: taken.group, decision: today, userAgent, enforced: enforce });
      }
      if (!today.over || !enforce) return;
      return reply
        .code(429)
        .header('retry-after', String(today.secondsLeft))
        .send({ statusCode: 429, message: 'Too Many Requests' });
    }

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
    return reply
      .code(429)
      .header('retry-after', String(decision.retryAfterSeconds))
      .send({ statusCode: 429, message: 'Too Many Requests' });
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
