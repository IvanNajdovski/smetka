import { execFile, spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { and, eq, gte, inArray, isNull, sql } from 'drizzle-orm';

import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { goldRuns, ingestRunChains, ingestRuns, silverRuns } from '../database/schema.js';

type TRunKind = 'ingest' | 'gold';

// catch-up gives up after this many starts of one job in a day, so a job
// that crashes the API on every start can't loop
const MAX_CATCH_UP_STARTS = 3;
// the day's gold job (the passes across chains) normally starts once every
// chain is in (day_complete.py, asked after each import and poll); at this
// hour it starts anyway if it hasn't run today. After poll_daily's 16:00
// deadline, when every probed chain is ingested whatever its stamp says
const GOLD_FALLBACK_HOUR = 17;
// gold_runs.source of the day's job; per-chain syncs (chain_pipeline.py)
// record 'chain_sync' and manual runs 'manual', and must not count
const GOLD_DAILY_SOURCE = 'scheduler';
// services/ingest's freshness_trial.py: could Viola/Stokomak/Zito start at
// 10:05 instead of 11:00? Sample at 10:05, compare after run_daily.py, up to
// and including this day; then remove the trial (verdicts in
// data/logs/freshness_trial.md)
const FRESHNESS_TRIAL_UNTIL = '2026-11-16';
const TIME_ZONE = 'Europe/Skopje';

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
 * Each chain gets silver for its new listings and its own gold sync right
 * after its parse, inside run_daily.py and poll_daily.py
 * (chain_pipeline.py). The passes across chains (run_gold_daily.sh: merges,
 * splits, quality report, snapshot) run once a day, once every chain is in:
 * after each import and poll this asks day_complete.py and starts gold on
 * the first yes. 17:00 is the fallback for a day a chain never came in.
 * Bulk silver for a whole chain stays manual (silver-for-chain skill).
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
  private pollRunning = false;
  private rsDailyRunning = false;
  private goldRunning = false;
  // run_daily.py and poll_daily.py both parse MK days and end with
  // new_listings.py's silver step; run them one after the other, never
  // side by side
  private mkQueue: Promise<void> = Promise.resolve();

  constructor(
    private readonly config: ConfigService,
    @Inject('DRIZZLE_DB') private readonly db: TDrizzleDB,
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
        `ingest scheduler enabled: poll_daily.py every 30 min 06:00-21:30, run_daily.py 11:00, run_gold_daily.sh once every chain is in (${GOLD_FALLBACK_HOUR}:00 at the latest), ` +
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
  async runDaily(): Promise<void> {
    if (!this.enabled) return;
    if (this.dailyRunning) {
      this.logger.warn('run_daily.py already queued or running — skipping this trigger');
      return;
    }
    this.dailyRunning = true;
    try {
      await this.inMkQueue(() => this.runScript('run_daily.py', 'run_daily.log', { run: 'ingest', job: 'run_daily' }));
    } finally {
      this.dailyRunning = false;
    }
    if (this.inFreshnessTrial()) {
      await this.runPlainScript('freshness_trial.py', ['compare'], 'freshness_trial.log');
    }
    // whatever the import's exit code (a site down mustn't hold gold back)
    await this.startGoldIfDayComplete('run_daily.py ended');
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
      await this.inMkQueue(() => this.runScript('poll_daily.py', 'poll_daily.log', { run: 'ingest', job: 'poll_daily' }));
    } finally {
      this.pollRunning = false;
    }
    await this.startGoldIfDayComplete('every chain is in');
  }

  private inMkQueue(job: () => Promise<void>): Promise<void> {
    const run = this.mkQueue.then(job);
    this.mkQueue = run.catch(() => undefined);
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

  // 17:00 — only does something on a day gold hasn't started yet (a chain
  // never came in, or the import is still running)
  @Cron(`0 ${GOLD_FALLBACK_HOUR} * * *`, { name: 'ingest-run-gold-fallback', timeZone: TIME_ZONE })
  async goldFallback(): Promise<void> {
    await this.startGoldIfDue(`${GOLD_FALLBACK_HOUR}:00 fallback`);
  }

  // the day's gold job once every chain is in; a no-op once it ran today
  private async startGoldIfDayComplete(why: string): Promise<void> {
    if (!this.enabled || this.goldRunning) return;
    try {
      if (!(await this.needsRun('gold', 'gold', this.skopjeNow().dayStart))) return;
    } catch {
      return; // the 17:00 fallback still runs
    }
    if (await this.dayComplete()) {
      await this.startGoldIfDue(why);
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

  // once a day: skipped when a gold run already finished or is running today
  private async startGoldIfDue(why: string): Promise<void> {
    if (!this.enabled || this.goldRunning) return;
    try {
      if (!(await this.needsRun('gold', 'gold', this.skopjeNow().dayStart))) return;
    } catch (err) {
      this.logger.warn(`could not check today's gold runs (${(err as Error).message}) — starting gold anyway`);
    }
    this.logger.log(`starting gold: ${why}`);
    await this.runGoldDaily();
  }

  // Gold sync, merges, cleanups, quality report and a snapshot; 1.5-6
  // hours. Not in the MK queue: it would hold up the polls for hours, and
  // it spends a different Gemini model's quota than new_listings.py's
  // silver (both reset at 09:00, so a manual backfill on gold's model in
  // the morning takes quota from this run). The script logs to
  // data/logs/gold_daily_<date>.log itself.
  async runGoldDaily(): Promise<void> {
    if (!this.enabled) return;
    if (this.goldRunning) {
      this.logger.warn('run_gold_daily.sh still running — skipping this trigger');
      return;
    }
    this.goldRunning = true;
    try {
      await this.runScript('run_gold_daily.sh', 'gold_daily_scheduler.log', { run: 'gold', job: 'gold', bash: true });
    } finally {
      this.goldRunning = false;
    }
  }

  // a daily job whose time has passed today and that has no finished or
  // still-running run today is started now. The polls need none of this:
  // the next half hour's poll ingests whatever a missed one would have.
  private async catchUp(): Promise<void> {
    try {
      const now = this.skopjeNow();
      if (now.minutes >= 11 * 60 && (await this.needsRun('ingest', 'run_daily', now.dayStart))) {
        // gold follows when it ends
        this.logger.warn('catch-up: no finished run_daily today — starting run_daily.py');
        void this.runDaily();
      } else if (
        now.minutes >= 11 * 60 &&
        (await this.needsRun('gold', 'gold', now.dayStart)) &&
        (now.minutes >= GOLD_FALLBACK_HOUR * 60 || (await this.dayComplete()))
      ) {
        // every chain is in (or it's past the fallback) and gold never finished
        this.logger.warn('catch-up: no finished gold run today — starting run_gold_daily.sh');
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
      if (stale.length) {
        const ids = stale.map((r) => r.id);
        await this.db
          .update(ingestRunChains)
          .set({ archiveStatus: 'interrupted' })
          .where(and(inArray(ingestRunChains.ingestRunId, ids), eq(ingestRunChains.archiveStatus, 'running')));
        await this.db
          .update(ingestRunChains)
          .set({ parseStatus: 'interrupted' })
          .where(and(inArray(ingestRunChains.ingestRunId, ids), inArray(ingestRunChains.parseStatus, ['running', 'pending'])));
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
    const done = { finishedAt: new Date(), status: code === 0 ? 'ok' : 'failed', exitCode: code };
    try {
      if (kind === 'ingest') {
        await this.db.update(ingestRuns).set(done).where(eq(ingestRuns.id, id));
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
    opts: { run: TRunKind; job: string; bash?: boolean },
  ): Promise<void> {
    // defaults assume the monorepo's standard layout (services/api and
    // services/ingest as siblings) and that Nest starts from services/api/
    // (true for both `pnpm start:dev` and `node dist/main.js` run there) —
    // overridable via env for a deployment that doesn't match that shape.
    const { ingestDir, logsDir, uvBin } = this.ingestPaths();

    await mkdir(logsDir, { recursive: true });
    const out = createWriteStream(join(logsDir, logFile), { flags: 'a' });
    // gold writes its own dated log; the others append to logFile
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: TIME_ZONE }).replaceAll('-', '');
    const shownLog = opts.run === 'gold' ? `data/logs/gold_daily_${today}.log` : `data/logs/${logFile}`;
    const runId = await this.openRun(opts.run, opts.job, shownLog);

    this.logger.log(`starting ${script} (cwd=${ingestDir})`);
    let exitCode: number | null = null;
    await new Promise<void>((resolvePromise) => {
      // SMETKA_ACTOR makes services/ingest's db.connect() record the ingest
      // scheduler system user (not Claude Code) as created_by/updated_by.
      // PYTHONUNBUFFERED: Python buffers stdout written to a pipe, so the
      // log stayed empty until a run ended (or lost the tail on a crash)
      const [cmd, args] = opts.bash ? ['bash', [script]] : [uvBin, ['run', script]];
      const child = spawn(cmd, args, {
        cwd: ingestDir,
        env: {
          ...process.env,
          SMETKA_ACTOR: 'ingest-scheduler',
          PYTHONUNBUFFERED: '1',
          // db.connect() stamps it on the rows the script creates
          ...(runId ? { [opts.run === 'gold' ? 'SMETKA_GOLD_RUN_ID' : 'SMETKA_INGEST_RUN_ID']: runId } : {}),
        },
      });
      child.stdout.pipe(out, { end: false });
      child.stderr.pipe(out, { end: false });
      child.on('close', (code) => {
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
