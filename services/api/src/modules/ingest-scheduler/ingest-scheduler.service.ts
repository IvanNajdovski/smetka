import { execFile, spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { and, eq, gte, inArray, isNull, sql } from 'drizzle-orm';

import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { PushSenderService } from '../push/push-sender.service.js';
import { goldRuns, ingestRunChains, ingestRuns, silverRuns } from '../database/schema.js';

type TRunKind = 'ingest' | 'gold';

// catch-up gives up after this many starts of one job in a day, so a job
// that crashes the API on every start can't loop
const MAX_CATCH_UP_STARTS = 3;
// the site's prices (chain_stats.py) are refreshed once every chain is in
// (day_complete.py, asked after each import and poll); at this hour anyway
// if they weren't today. After poll_daily's 16:00 deadline
const PRICES_FALLBACK_HOUR = 17;
// silver + gold for the day before start at 00:30 (run_gold_daily.sh); a
// catch-up start after a restart is only made before run_daily's 11:00
const NIGHT_GOLD_MINUTES = 30;
const NIGHT_GOLD_LATEST_MINUTES = 11 * 60;
// gold_runs.source of the day's job; per-chain syncs (chain_pipeline.py)
// record 'chain_sync' and manual runs 'manual', and must not count
const GOLD_DAILY_SOURCE = 'scheduler';
// services/ingest's freshness_trial.py: could Viola/Stokomak/Zito start at
// 10:05 instead of 11:00? Sample at 10:05, compare after run_daily.py, up to
// and including this day; then remove the trial (verdicts in
// data/logs/freshness_trial.md)
const FRESHNESS_TRIAL_UNTIL = '2026-11-16';
const TIME_ZONE = 'Europe/Skopje';
// chains whose archive takes most of the day (Tinex: ~2,000 pages paced 20 s
// apart, ~12.5 h): their own job (run_daily_slow) in their own queue, so the
// 11:00 run, the polls and "Ingest now" never wait for them
const SLOW_CHAINS = ['tinex'];
// "Stop ingest": SIGTERM to the script's process group, SIGKILL if it is
// still there after this long
const STOP_GRACE_MS = 30_000;

/**
 * Spawns services/ingest's own scripts on a schedule — this is the ONLY
 * thing this module does; all real pipeline logic (archiving, parsing)
 * stays in Python, in services/ingest, completely unaware NestJS is the
 * one calling it now. Replaces the plain OS crontab this repo ran with
 * briefly (2026-08-31) once it was decided the backend, not the host
 * machine, should own scheduling once deployed — see
 * services/ingest/README.md's "Scheduling" section.
 *
 * A THIRD job, `run_llm_pipeline.py` (LLM matching/categorization/audits
 * against the old products/product_aliases tables), used to run here at
 * 12:00 — retired 2026-09-19 alongside those tables.
 * Daytime imports only archive and parse (run_daily.py and poll_daily.py
 * with --no-silver). Once every chain is in (day_complete.py, asked after
 * each import and poll; 17:00 at the latest) the site's prices are refreshed
 * (chain_stats.py + fetch_flyers.py, minutes), then the web shops' prices
 * once a day (online_shops.py). Silver for the day's new
 * listings and every gold pass run at night: run_gold_daily.sh at 00:30 for
 * the day before (SMETKA_DAY), starting with new_listings.py.
 * Bulk silver for a whole chain stays manual (silver-for-chain skill).
 *
 * Manual ingests (the admin's "Ingest now"): the API queues an ingest_runs
 * row (job 'manual', status 'queued', requested_chains); a cron here claims
 * queued rows every minute and runs run_daily.py --no-silver for those
 * chains in the MK queue, then refreshes prices. SLOW_CHAINS (Tinex, ~12.5 h)
 * run in a queue of their own, at 11:00 as job run_daily_slow and on request,
 * so they never hold up the other chains.
 *
 * Each run gets an ingest_runs or gold_runs row (the admin Runs page): opened
 * here, its id passed to the script as SMETKA_INGEST_RUN_ID or
 * SMETKA_GOLD_RUN_ID (services/ingest's
 * run_log.py adds what the script did), closed here with the exit code.
 *
 * Off unless INGEST_SCHEDULER_ENABLED=true: running the API locally (e.g. for
 * /admin tools) must not start a price import as a side effect. When the API
 * runs as several instances, set it on exactly one: nothing else stops two
 * from starting the same job, and a starting instance marks every `running`
 * row as interrupted.
 *
 * INGEST_CATCH_UP_ENABLED=true (meant for the deployed server, not for
 * `start:dev`, where every file edit restarts the API): on startup, a daily
 * job whose time has passed and that has no finished run today is started,
 * so a deploy or crash during the 11:00 import or the gold run doesn't cost
 * the day. Both scripts pick up where the killed run stopped.
 *
 * "Stop ingest" (the admin): the API marks the run 'stopping'; a cron here
 * kills that run's script (its whole process group: uv, Python and its
 * workers) within a minute and closes the run as 'stopped', its unfinished
 * chain steps 'interrupted'. A 'stopping' row this worker isn't running (a
 * worker that died, the other machine's) is closed the same way.
 *
 * ALERT_WEBHOOK_URL (optional): where the 22:00 check posts `{ text }` when
 * a chain that published during the last week has no price list today.
 */
@Injectable()
export class IngestSchedulerService implements OnModuleInit {
  private readonly logger = new Logger(IngestSchedulerService.name);
  private readonly enabled: boolean;
  // Serbia's daily pull is off unless INGEST_RS_ENABLED=true: the app
  // compares MK prices only for now (user decision 2026-11-06)
  private readonly rsEnabled: boolean;
  private readonly catchUpEnabled: boolean;
  private readonly alertWebhookUrl: string | undefined;
  private dailyRunning = false;
  private slowDailyRunning = false;
  private pollRunning = false;
  private rsDailyRunning = false;
  private goldRunning = false;
  private manualRunning = false;
  private pricesRunning = false;
  // ingest run id -> its running script, for Stop ingest
  private readonly children = new Map<string, ChildProcess>();
  // runs Stop ingest killed: closed as 'stopped', not 'failed'
  private readonly stoppedRuns = new Set<string>();
  // the Skopje day the site's prices were last refreshed for (in memory: a
  // restart refreshes once more, which is harmless)
  private pricesDay: string | undefined;
  private onlineShopsDay: string | undefined;
  // stores with a parsed list for pricesDay when its refresh ran: a chain
  // whose poll lands later (after the 17:00 fallback) refreshes them again
  private pricesStores = 0;
  // run_daily.py and poll_daily.py both parse MK days and end with
  // new_listings.py's silver step; run them one after the other, never
  // side by side
  private mkQueue: Promise<void> = Promise.resolve();
  // SLOW_CHAINS' runs, one after the other but beside the MK queue (other
  // chains, other stores: their parses don't touch each other's rows)
  private slowQueue: Promise<void> = Promise.resolve();

  constructor(
    private readonly config: ConfigService,
    @Inject('DRIZZLE_DB') private readonly db: TDrizzleDB,
    private readonly pushSender: PushSenderService,
  ) {
    this.enabled = this.config.get<string>('INGEST_SCHEDULER_ENABLED') === 'true';
    this.rsEnabled = this.config.get<string>('INGEST_RS_ENABLED') === 'true';
    this.catchUpEnabled = this.config.get<string>('INGEST_CATCH_UP_ENABLED') === 'true';
    this.alertWebhookUrl = this.config.get<string>('ALERT_WEBHOOK_URL') || undefined;
  }

  async onModuleInit(): Promise<void> {
    if (this.enabled) {
      // only the instance that runs the jobs may call their rows dead
      await this.markInterruptedRuns();
      this.logger.log(
        `ingest scheduler enabled: poll_daily.py every 30 min 06:00-21:30 and run_daily.py 11:00 (archive + parse), prices once every chain is in (${PRICES_FALLBACK_HOUR}:00 at the latest), silver + gold 00:30 for the day before, manual ingests every minute, ` +
          (this.rsEnabled ? 'run_rs_daily.py 11:15' : 'run_rs_daily.py off (INGEST_RS_ENABLED)') +
          `, missed-day check 22:00 (${this.alertWebhookUrl ? 'webhook set' : 'log only'})`,
      );
      if (this.catchUpEnabled) {
        // not awaited: startup must not wait for an hours-long run
        void this.catchUp();
      }
    } else {
      this.logger.warn('ingest scheduler disabled (set INGEST_SCHEDULER_ENABLED=true to run it)');
    }
  }

  // 11:00 — an hour after the legal 10:00 daily price-list publish mandate,
  // for the chains that print no update time (run_daily.py skips the ones
  // poll_daily.py covers). archive -> reseed stores -> parse -> new listings.
  @Cron('0 11 * * *', { name: 'ingest-run-daily', timeZone: TIME_ZONE })
  async runDaily(catchUp = false): Promise<void> {
    if (!this.enabled) return;
    if (this.dailyRunning) {
      this.logger.warn('run_daily.py already queued or running — skipping this trigger');
      return;
    }
    this.dailyRunning = true;
    try {
      await this.inMkQueue(() =>
        this.runScript('run_daily.py', 'run_daily.log', {
          run: 'ingest',
          job: 'run_daily',
          // a catch-up leaves chains already parsed today alone: re-parsing
          // them is the slow rebuild path and kept the NAS's CPU full for hours
          args: [...(catchUp ? ['--no-silver', '--missing-only'] : ['--no-silver']), `--except=${SLOW_CHAINS.join(',')}`],
        }),
      );
    } finally {
      this.dailyRunning = false;
    }
    if (this.inFreshnessTrial()) {
      await this.runPlainScript('freshness_trial.py', ['compare'], 'freshness_trial.log');
    }
    // whatever the import's exit code (a site down mustn't hold prices back)
    if (this.pricesDay === this.skopjeNow().day) await this.refreshPrices('run_daily.py ended after the refresh');
    else await this.refreshPricesIfDayComplete('run_daily.py ended');
  }

  // 11:00 too, beside runDaily: SLOW_CHAINS in their own queue. Prices are
  // refreshed when they end (after the 17:00 fallback on most days)
  @Cron('0 11 * * *', { name: 'ingest-run-daily-slow', timeZone: TIME_ZONE })
  async runSlowDaily(catchUp = false): Promise<void> {
    if (!this.enabled) return;
    if (this.slowDailyRunning) {
      this.logger.warn(`run_daily.py ${SLOW_CHAINS.join(' ')} already queued or running — skipping this trigger`);
      return;
    }
    this.slowDailyRunning = true;
    try {
      await this.inSlowQueue(() =>
        this.runScript('run_daily.py', 'run_daily_slow.log', {
          run: 'ingest',
          job: 'run_daily_slow',
          args: [...(catchUp ? ['--no-silver', '--missing-only'] : ['--no-silver']), ...SLOW_CHAINS],
        }),
      );
    } finally {
      this.slowDailyRunning = false;
    }
    if (this.pricesDay === this.skopjeNow().day) await this.refreshPrices(`run_daily.py ${SLOW_CHAINS.join(' ')} ended after the refresh`);
    else await this.refreshPricesIfDayComplete(`run_daily.py ${SLOW_CHAINS.join(' ')} ended`);
  }

  // 10:05, during the trial only: the biggest Viola/Stokomak/Zito store's
  // list, to compare with what 11:00 gets (~10 min, one request at a time)
  @Cron('5 10 * * *', { name: 'ingest-freshness-trial', timeZone: TIME_ZONE })
  async freshnessTrial(): Promise<void> {
    if (!this.enabled || !this.inFreshnessTrial()) return;
    await this.runPlainScript('freshness_trial.py', ['fetch'], 'freshness_trial.log');
  }

  private inFreshnessTrial(): boolean {
    return this.skopjeNow().day <= FRESHNESS_TRIAL_UNTIL;
  }

  // a helper script with no run row of its own, appending to logFile
  private async runPlainScript(script: string, args: string[], logFile: string): Promise<void> {
    const { ingestDir, logsDir, uvBin } = this.ingestPaths();
    await mkdir(logsDir, { recursive: true });
    const out = createWriteStream(join(logsDir, logFile), { flags: 'a' });
    await new Promise<void>((resolvePromise) => {
      const child = spawn(uvBin, ['run', script, ...args], {
        cwd: ingestDir,
        env: { ...process.env, SMETKA_ACTOR: 'ingest-scheduler', PYTHONUNBUFFERED: '1' },
      });
      child.stdout.pipe(out, { end: false });
      child.stderr.pipe(out, { end: false });
      child.on('close', (code) => {
        out.end();
        if (code !== 0) this.logger.warn(`${script} ${args.join(' ')} exited with code ${code} — see ${logFile}`);
        resolvePromise();
      });
      child.on('error', (err) => {
        out.end();
        this.logger.warn(`${script} failed to start: ${err.message}`);
        resolvePromise();
      });
    });
  }

  // every 30 min from 06:00 to 21:30: probes the chains that print an
  // update time and ingests each one whose list for today is out
  // (docs/chain-freshness.md); a poll with nothing new takes a few seconds.
  // They publish 04:00-13:20, so nothing is polled at night. A poll still
  // queued or running (a Spar archive takes ~40 min) makes the next skip.
  @Cron('*/30 6-21 * * *', { name: 'ingest-poll-daily', timeZone: TIME_ZONE })
  async pollDaily(): Promise<void> {
    if (!this.enabled) return;
    if (this.pollRunning) return;
    this.pollRunning = true;
    try {
      await this.inMkQueue(() =>
        this.runScript('poll_daily.py', 'poll_daily.log', { run: 'ingest', job: 'poll_daily', args: ['--no-silver'] }),
      );
    } finally {
      this.pollRunning = false;
    }
    if (this.enabled && this.pricesDay === this.skopjeNow().day) {
      // the day's refresh ran before this chain was in; until now it showed its earlier prices
      if ((await this.parsedStores(this.pricesDay)) > this.pricesStores) await this.refreshPrices('a chain came in after the refresh');
      return;
    }
    await this.refreshPricesIfDayComplete('every chain is in');
  }

  // stores with a parsed price list for the day (store_days)
  private async parsedStores(day: string): Promise<number> {
    const [row] = await this.db.execute<{ n: number }>(sql`select count(*)::int as n from store_days where day = ${day}::date`);
    return row?.n ?? 0;
  }

  private inMkQueue(job: () => Promise<void>): Promise<void> {
    const run = this.mkQueue.then(job);
    this.mkQueue = run.catch(() => undefined);
    return run;
  }

  private inSlowQueue(job: () => Promise<void>): Promise<void> {
    const run = this.slowQueue.then(job);
    this.slowQueue = run.catch(() => undefined);
    return run;
  }

  // 11:15 — RS is a bulk portal pull (conditional-GET, not a same-day-
  // publication race the way MK's archiver.py is), so it doesn't need
  // MK's 10:00-mandate-driven timing; run_rs_daily.py's own docstring has
  // the full reasoning for why this stays a separate schedule/script
  // rather than folding into run_daily.py. Found live 2026-09-01: this
  // pipeline had only ever run once (2026-08-30's historical pull) —
  // services/ingest/CLAUDE.md described it as meant to run "on its own
  // schedule," but that schedule was never actually created before now.
  @Cron('15 11 * * *', { name: 'ingest-run-rs-daily', timeZone: TIME_ZONE })
  async runRsDaily(): Promise<void> {
    if (!this.enabled || !this.rsEnabled) return;
    if (this.rsDailyRunning) {
      this.logger.warn('run_rs_daily.py already in progress — skipping this trigger');
      return;
    }
    this.rsDailyRunning = true;
    try {
      await this.runScript('run_rs_daily.py', 'run_rs_daily.log', { run: 'ingest', job: 'run_rs_daily' });
    } finally {
      this.rsDailyRunning = false;
    }
  }

  // 17:00 — the site's prices for a day a chain never came in
  @Cron(`0 ${PRICES_FALLBACK_HOUR} * * *`, { name: 'ingest-prices-fallback', timeZone: TIME_ZONE })
  async pricesFallback(): Promise<void> {
    if (!this.enabled || this.pricesDay === this.skopjeNow().day) return;
    await this.refreshPrices(`${PRICES_FALLBACK_HOUR}:00 fallback`);
  }

  // once a day, when every chain is in; a no-op once it ran today
  private async refreshPricesIfDayComplete(why: string): Promise<void> {
    if (!this.enabled || this.pricesDay === this.skopjeNow().day) return;
    if (await this.dayComplete()) await this.refreshPrices(why);
  }

  // the day's chain prices and stats (gold_chain_prices, the home page) and
  // flyers, for today's parsed lists and the gold as it stands; minutes.
  // New listings join gold at night, and the night run refreshes them again
  private async refreshPrices(why: string): Promise<void> {
    if (this.pricesRunning) return;
    this.pricesRunning = true;
    const { day } = this.skopjeNow();
    try {
      this.logger.log(`refreshing the site's prices for ${day}: ${why}`);
      const stores = await this.parsedStores(day).catch(() => 0);
      await this.runPlainScript('chain_stats.py', ['--day', day], 'prices_refresh.log');
      this.pricesStores = stores;
      await this.runPlainScript('fetch_flyers.py', [], 'prices_refresh.log');
      this.pricesDay = day;
      // the day's push notifications, once today's prices are in (one per
      // user a day: a later refresh finds the day already claimed)
      void this.pushSender.sendDaily(day).catch((error: unknown) => this.logger.error(`push failed: ${String(error)}`));
      // the web shops' prices, ~20 paced minutes (Zegin's 294 pages): on its
      // own, so nothing waits for it; a shop that fails keeps its last prices
      if (this.onlineShopsDay !== day) {
        this.onlineShopsDay = day;
        void this.runPlainScript('online_shops.py', [], 'online_shops.log');
      }
    } finally {
      this.pricesRunning = false;
    }
  }

  // services/ingest's day_complete.py: exit 0 when run_daily.py has finished
  // today and every probed chain was ingested. Any error counts as "not yet"
  private dayComplete(): Promise<boolean> {
    const { ingestDir, uvBin } = this.ingestPaths();
    return new Promise((resolvePromise) => {
      execFile(uvBin, ['run', 'day_complete.py'], { cwd: ingestDir, timeout: 120_000 }, (err, stdout) => {
        const said = stdout.trim().split('\n').pop();
        if (said) this.logger.log(`day_complete.py: ${said}`);
        resolvePromise(!err);
      });
    });
  }

  // 00:30 — silver for yesterday's new listings, then every gold pass
  @Cron(`${NIGHT_GOLD_MINUTES} 0 * * *`, { name: 'ingest-night-gold', timeZone: TIME_ZONE })
  async nightGold(): Promise<void> {
    await this.startGoldIfDue('00:30 night run');
  }

  // once a night: skipped when a gold run already finished or is running today
  private async startGoldIfDue(why: string): Promise<void> {
    if (!this.enabled || this.goldRunning) return;
    try {
      if (!(await this.needsRun('gold', 'gold', this.skopjeNow().dayStart))) return;
    } catch (err) {
      this.logger.warn(`could not check tonight's gold runs (${(err as Error).message}) — starting gold anyway`);
    }
    this.logger.log(`starting silver + gold for ${this.priceDayBefore()}: ${why}`);
    await this.runGoldDaily();
  }

  // the Skopje day before today (the price day the night run is for)
  private priceDayBefore(): string {
    const { dayStart } = this.skopjeNow();
    return new Date(dayStart.getTime() - 12 * 3600 * 1000).toLocaleDateString('sv-SE', { timeZone: TIME_ZONE });
  }

  // Silver, gold sync, merges, cleanups, quality report and a snapshot;
  // 1.5-6 hours. Not in the MK queue: it would hold up the morning polls,
  // which only archive and parse. Silver and gold spend different Gemini
  // models' quotas (both reset at 09:00). The script logs to
  // data/logs/gold_daily_<day>.log itself.
  async runGoldDaily(day = this.priceDayBefore()): Promise<void> {
    if (!this.enabled) return;
    if (this.goldRunning) {
      this.logger.warn('run_gold_daily.sh still running — skipping this trigger');
      return;
    }
    this.goldRunning = true;
    try {
      await this.runScript('run_gold_daily.sh', 'gold_daily_scheduler.log', {
        run: 'gold',
        job: 'gold',
        bash: true,
        env: { SMETKA_DAY: day },
        logDay: day,
      });
    } finally {
      this.goldRunning = false;
    }
  }

  // every minute: the admin's "Ingest now" requests (ingest_runs rows with
  // status 'queued'), oldest first, one at a time through the MK queue
  @Cron('* * * * *', { name: 'ingest-manual-queue', timeZone: TIME_ZONE })
  async runManualIngests(): Promise<void> {
    if (!this.enabled || this.manualRunning) return;
    this.manualRunning = true;
    try {
      for (;;) {
        const [next] = await this.db
          .select({ id: ingestRuns.id, chains: ingestRuns.requestedChains })
          .from(ingestRuns)
          .where(eq(ingestRuns.status, 'queued'))
          .orderBy(ingestRuns.startedAt)
          .limit(1);
        if (!next) break;
        const requested = (next.chains ?? []).filter((c) => /^[a-z0-9_]+$/.test(c));
        // SLOW_CHAINS go to their own queue (a run row of their own when the
        // request also names other chains), not waited for here
        const slow = requested.filter((c) => SLOW_CHAINS.includes(c));
        const chainSlugs = requested.filter((c) => !SLOW_CHAINS.includes(c));
        if (slow.length && !chainSlugs.length) {
          const claimed = await this.db
            .update(ingestRuns)
            .set({ status: 'running', startedAt: new Date(), logFile: 'data/logs/manual_ingest.log' })
            .where(and(eq(ingestRuns.id, next.id), eq(ingestRuns.status, 'queued')))
            .returning({ id: ingestRuns.id });
          if (claimed.length) void this.runSlowManual(slow, next.id);
          continue;
        }
        if (slow.length) void this.runSlowManual(slow);
        let ran = false;
        // it stays 'queued' while an 11:00 run or a poll holds the MK queue,
        // and is claimed only when its turn comes (Stop ingest may take it
        // out meanwhile: only the row still queued moves on)
        await this.inMkQueue(async () => {
          const claimed = await this.db
            .update(ingestRuns)
            .set({ status: 'running', startedAt: new Date(), logFile: 'data/logs/manual_ingest.log' })
            .where(and(eq(ingestRuns.id, next.id), eq(ingestRuns.status, 'queued')))
            .returning({ id: ingestRuns.id });
          if (!claimed.length) return;
          if (!chainSlugs.length) {
            await this.closeRun('ingest', next.id, 2);
            return;
          }
          this.logger.log(`manual ingest: ${chainSlugs.join(', ')}`);
          ran = true;
          await this.runScript('run_daily.py', 'manual_ingest.log', {
            run: 'ingest',
            job: 'manual',
            args: ['--no-silver', ...chainSlugs],
            runId: next.id,
          });
        });
        if (!ran) continue;
        // the new list on the site now, not at the next refresh
        if (this.pricesDay === this.skopjeNow().day) await this.refreshPrices(`manual ingest of ${chainSlugs.join(', ')}`);
      }
    } catch (err) {
      this.logger.warn(`manual ingest queue failed: ${(err as Error).message}`);
    } finally {
      this.manualRunning = false;
    }
  }

  // a manual ingest of SLOW_CHAINS in their queue; runId: the request's own
  // row, when it named only them
  private async runSlowManual(chains: string[], runId?: string): Promise<void> {
    try {
      this.logger.log(`manual ingest (own queue): ${chains.join(', ')}`);
      await this.inSlowQueue(() =>
        this.runScript('run_daily.py', 'manual_ingest.log', { run: 'ingest', job: 'manual', args: ['--no-silver', ...chains], runId }),
      );
      if (this.pricesDay === this.skopjeNow().day) await this.refreshPrices(`manual ingest of ${chains.join(', ')}`);
    } catch (err) {
      this.logger.warn(`manual ingest of ${chains.join(', ')} failed: ${(err as Error).message}`);
    }
  }

  // every minute: runs the admin asked to stop (Stop ingest). Ours: kill the
  // script's process group (closeRun then writes 'stopped'). Not ours (no
  // live script here): close the row now so the chain can be retried
  @Cron('* * * * *', { name: 'ingest-stop-requests', timeZone: TIME_ZONE })
  async handleStopRequests(): Promise<void> {
    if (!this.enabled) return;
    try {
      const rows = await this.db.select({ id: ingestRuns.id }).from(ingestRuns).where(eq(ingestRuns.status, 'stopping'));
      for (const { id } of rows) {
        const child = this.children.get(id);
        if (!child) {
          await this.db.update(ingestRuns).set({ status: 'stopped', finishedAt: new Date() }).where(eq(ingestRuns.id, id));
          await this.interruptChainSteps([id]);
          this.logger.warn(`stop: run ${id} had no script here; closed as stopped`);
          continue;
        }
        if (this.stoppedRuns.has(id)) continue;
        this.stoppedRuns.add(id);
        this.logger.warn(`stop: killing run ${id} (pid ${child.pid})`);
        this.killGroup(child, 'SIGTERM');
        setTimeout(() => {
          if (this.children.get(id) === child) this.killGroup(child, 'SIGKILL');
        }, STOP_GRACE_MS).unref();
      }
    } catch (err) {
      this.logger.warn(`stop requests check failed: ${(err as Error).message}`);
    }
  }

  // the script runs in its own process group (spawn detached): a negative
  // pid signals uv, Python and whatever Python started
  private killGroup(child: ChildProcess, signal: NodeJS.Signals): void {
    if (!child.pid) return;
    try {
      process.kill(-child.pid, signal);
    } catch {
      try {
        child.kill(signal);
      } catch {
        // already gone
      }
    }
  }

  // a run's chain steps that never finished
  private async interruptChainSteps(ids: string[]): Promise<void> {
    if (!ids.length) return;
    await this.db
      .update(ingestRunChains)
      .set({ archiveStatus: 'interrupted' })
      .where(and(inArray(ingestRunChains.ingestRunId, ids), inArray(ingestRunChains.archiveStatus, ['running', 'pending'])));
    await this.db
      .update(ingestRunChains)
      .set({ parseStatus: 'interrupted' })
      .where(and(inArray(ingestRunChains.ingestRunId, ids), inArray(ingestRunChains.parseStatus, ['running', 'pending'])));
  }

  // a daily job whose time has passed today and that has no finished or
  // still-running run today is started now. The polls need none of this:
  // the next half hour's poll ingests whatever a missed one would have.
  private async catchUp(): Promise<void> {
    try {
      const now = this.skopjeNow();
      if (now.minutes >= 11 * 60 && (await this.needsRun('ingest', 'run_daily_slow', now.dayStart))) {
        this.logger.warn(`catch-up: no finished run_daily_slow today — starting run_daily.py ${SLOW_CHAINS.join(' ')}`);
        void this.runSlowDaily(true);
      }
      if (now.minutes >= 11 * 60 && (await this.needsRun('ingest', 'run_daily', now.dayStart))) {
        // gold follows when it ends
        this.logger.warn('catch-up: no finished run_daily today — starting run_daily.py for the chains missing today');
        void this.runDaily(true);
      } else if (
        now.minutes >= NIGHT_GOLD_MINUTES &&
        now.minutes < NIGHT_GOLD_LATEST_MINUTES &&
        (await this.needsRun('gold', 'gold', now.dayStart))
      ) {
        // tonight's silver + gold never finished
        this.logger.warn('catch-up: no finished night gold run — starting run_gold_daily.sh');
        void this.runGoldDaily();
      }
    } catch (err) {
      this.logger.warn(`catch-up check failed: ${(err as Error).message}`);
    }
  }

  private skopjeNow(): { day: string; minutes: number; dayStart: Date } {
    const now = new Date();
    const day = now.toLocaleDateString('sv-SE', { timeZone: TIME_ZONE });
    const [h, m] = now
      .toLocaleTimeString('sv-SE', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit' })
      .split(':')
      .map(Number);
    const minutes = (h ?? 0) * 60 + (m ?? 0);
    return { day, minutes, dayStart: new Date(now.getTime() - (minutes * 60 + now.getSeconds()) * 1000) };
  }

  private async needsRun(kind: TRunKind, job: string, dayStart: Date): Promise<boolean> {
    const rows =
      kind === 'ingest'
        ? await this.db
            .select({ status: ingestRuns.status })
            .from(ingestRuns)
            .where(and(eq(ingestRuns.job, job), gte(ingestRuns.startedAt, dayStart)))
        : await this.db
            .select({ status: goldRuns.status })
            .from(goldRuns)
            .where(and(eq(goldRuns.source, GOLD_DAILY_SOURCE), gte(goldRuns.startedAt, dayStart)));
    if (rows.some((r) => r.status === 'ok' || r.status === 'running')) return false;
    if (rows.length >= MAX_CATCH_UP_STARTS) {
      this.logger.error(`catch-up: ${job} was started ${rows.length} times today without finishing — not trying again`);
      return false;
    }
    return true;
  }

  // 22:00, after the last poll (21:30): a chain with price lists on any of
  // the last 7 days and none today missed its day. Logged, and posted to
  // ALERT_WEBHOOK_URL when one is set.
  @Cron('0 22 * * *', { name: 'ingest-missed-day-check', timeZone: TIME_ZONE })
  async checkMissedDay(): Promise<void> {
    if (!this.enabled) return;
    try {
      const { day } = this.skopjeNow();
      const result = await this.db.execute<{ slug: string }>(sql`
        select c.slug
        from chains c
        where exists (
          select 1 from store_days d join stores s on s.store_no = d.store_no
          where s.chain_id = c.id and d.day >= ${day}::date - 7 and d.day < ${day}::date
        )
        and not exists (
          select 1 from store_days d join stores s on s.store_no = d.store_no
          where s.chain_id = c.id and d.day = ${day}::date
        )
        order by c.slug`);
      const rows = Array.isArray(result) ? result : ((result as { rows?: { slug: string }[] }).rows ?? []);
      const missing = rows.map((r) => r.slug);
      if (missing.length === 0) {
        this.logger.log(`missed-day check ${day}: every chain has today's price list`);
        return;
      }
      const text = `Сметка ingest ${day}: no price list today for ${missing.join(', ')}`;
      this.logger.error(text);
      if (this.alertWebhookUrl) {
        const res = await fetch(this.alertWebhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        });
        if (!res.ok) this.logger.warn(`alert webhook answered ${res.status}`);
      }
    } catch (err) {
      this.logger.warn(`missed-day check failed: ${(err as Error).message}`);
    }
  }

  // the scripts are child processes: an API restart kills them, and their
  // rows would say "running" for ever
  private async markInterruptedRuns(): Promise<void> {
    try {
      const done = { status: 'interrupted', finishedAt: new Date() };
      const stale = await this.db
        .update(ingestRuns)
        .set(done)
        .where(and(eq(ingestRuns.status, 'running'), isNull(ingestRuns.finishedAt)))
        .returning({ id: ingestRuns.id });
      // asked to stop before the restart: stopped
      const stopped = await this.db
        .update(ingestRuns)
        .set({ status: 'stopped', finishedAt: new Date() })
        .where(eq(ingestRuns.status, 'stopping'))
        .returning({ id: ingestRuns.id });
      await this.interruptChainSteps(stopped.map((r) => r.id));
      if (stale.length) {
        const ids = stale.map((r) => r.id);
        await this.interruptChainSteps(ids);
        await this.db
          .update(silverRuns)
          .set(done)
          .where(and(eq(silverRuns.status, 'running'), inArray(silverRuns.ingestRunId, ids)));
      }
      await this.db
        .update(goldRuns)
        .set(done)
        .where(and(eq(goldRuns.status, 'running'), isNull(goldRuns.finishedAt)));
    } catch (err) {
      this.logger.warn(`could not mark interrupted runs: ${(err as Error).message}`);
    }
  }

  // a run row is bookkeeping: failing to write one never stops the script
  private async openRun(kind: TRunKind, job: string, logFile: string): Promise<string | undefined> {
    try {
      const [row] =
        kind === 'ingest'
          ? await this.db.insert(ingestRuns).values({ job, logFile }).returning({ id: ingestRuns.id })
          : await this.db.insert(goldRuns).values({ logFile }).returning({ id: goldRuns.id });
      return row?.id;
    } catch (err) {
      this.logger.warn(`could not open a ${kind} run row: ${(err as Error).message}`);
      return undefined;
    }
  }

  private async closeRun(kind: TRunKind, id: string, code: number | null): Promise<void> {
    const stopped = kind === 'ingest' && this.stoppedRuns.delete(id);
    const done = { finishedAt: new Date(), status: stopped ? 'stopped' : code === 0 ? 'ok' : 'failed', exitCode: code };
    try {
      if (kind === 'ingest') {
        await this.db.update(ingestRuns).set(done).where(eq(ingestRuns.id, id));
        if (stopped) await this.interruptChainSteps([id]);
      } else {
        await this.db.update(goldRuns).set(done).where(eq(goldRuns.id, id));
      }
    } catch (err) {
      this.logger.warn(`could not close ${kind} run ${id}: ${(err as Error).message}`);
    }
  }

  private ingestPaths(): { ingestDir: string; logsDir: string; uvBin: string } {
    return {
      ingestDir: resolve(this.config.get<string>('INGEST_DIR') ?? join(process.cwd(), '..', 'ingest')),
      logsDir: resolve(this.config.get<string>('INGEST_LOGS_DIR') ?? join(process.cwd(), '..', '..', 'data', 'logs')),
      uvBin: this.config.get<string>('INGEST_UV_BIN') ?? 'uv',
    };
  }

  private async runScript(
    script: string,
    logFile: string,
    opts: {
      run: TRunKind;
      job: string;
      bash?: boolean;
      // extra arguments for the script
      args?: string[];
      // extra environment for the script
      env?: Record<string, string>;
      // a run row opened elsewhere (a queued manual ingest)
      runId?: string;
      // the day in gold's dated log name (default today)
      logDay?: string;
    },
  ): Promise<void> {
    // defaults assume the monorepo's standard layout (services/api and
    // services/ingest as siblings) and that Nest starts from services/api/
    // (true for both `pnpm start:dev` and `node dist/main.js` run there) —
    // overridable via env for a deployment that doesn't match that shape.
    const { ingestDir, logsDir, uvBin } = this.ingestPaths();

    await mkdir(logsDir, { recursive: true });
    const out = createWriteStream(join(logsDir, logFile), { flags: 'a' });
    // gold writes its own dated log; the others append to logFile
    const logDay = (opts.logDay ?? new Date().toLocaleDateString('sv-SE', { timeZone: TIME_ZONE })).replaceAll('-', '');
    const shownLog = opts.run === 'gold' ? `data/logs/gold_daily_${logDay}.log` : `data/logs/${logFile}`;
    const runId = opts.runId ?? (await this.openRun(opts.run, opts.job, shownLog));

    this.logger.log(`starting ${script} (cwd=${ingestDir})`);
    let exitCode: number | null = null;
    await new Promise<void>((resolvePromise) => {
      // SMETKA_ACTOR makes services/ingest's db.connect() record the ingest
      // scheduler system user (not Claude Code) as created_by/updated_by.
      // PYTHONUNBUFFERED: Python buffers stdout written to a pipe, so the
      // log stayed empty until a run ended (or lost the tail on a crash)
      const extra = opts.args ?? [];
      const [cmd, args] = opts.bash ? ['bash', [script, ...extra]] : [uvBin, ['run', script, ...extra]];
      const child = spawn(cmd, args, {
        cwd: ingestDir,
        // its own process group, so Stop ingest can end Python's workers too
        detached: opts.run === 'ingest',
        env: {
          ...process.env,
          SMETKA_ACTOR: 'ingest-scheduler',
          PYTHONUNBUFFERED: '1',
          ...opts.env,
          // db.connect() stamps it on the rows the script creates
          ...(runId ? { [opts.run === 'gold' ? 'SMETKA_GOLD_RUN_ID' : 'SMETKA_INGEST_RUN_ID']: runId } : {}),
        },
      });
      if (runId && opts.run === 'ingest') this.children.set(runId, child);
      child.stdout.pipe(out, { end: false });
      child.stderr.pipe(out, { end: false });
      child.on('close', (code) => {
        if (runId) this.children.delete(runId);
        exitCode = code;
        out.end();
        if (code === 0) {
          this.logger.log(`${script} finished (exit 0)`);
        } else {
          // don't throw — a bad ingest run is not a reason to crash the
          // API process; log it and let the next scheduled trigger retry
          this.logger.error(`${script} exited with code ${code} — see ${logFile}`);
        }
        resolvePromise();
      });
      child.on('error', (err) => {
        if (runId) this.children.delete(runId);
        out.end();
        this.logger.error(`${script} failed to start: ${err.message}`);
        resolvePromise();
      });
    });
    if (runId) {
      await this.closeRun(opts.run, runId, exitCode);
    }
  }
}
