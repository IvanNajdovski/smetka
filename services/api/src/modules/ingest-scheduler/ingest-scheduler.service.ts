import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';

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
 * Silver for new listings runs at the end of every MK ingest
 * (new_listings.py); gold runs once a day from run_gold_daily.sh at 09:07.
 * Bulk silver for a whole chain stays manual (silver-for-chain skill).
 *
 * Off unless INGEST_SCHEDULER_ENABLED=true: running the API locally (e.g. for
 * /admin tools) must not start a price import as a side effect.
 */
@Injectable()
export class IngestSchedulerService implements OnModuleInit {
  private readonly logger = new Logger(IngestSchedulerService.name);
  private readonly enabled: boolean;
  private dailyRunning = false;
  private pollRunning = false;
  private rsDailyRunning = false;
  private goldRunning = false;
  // run_daily.py and poll_daily.py both parse MK days and end with
  // new_listings.py's silver step; run them one after the other, never
  // side by side
  private mkQueue: Promise<void> = Promise.resolve();

  constructor(private readonly config: ConfigService) {
    this.enabled = this.config.get<string>('INGEST_SCHEDULER_ENABLED') === 'true';
  }

  onModuleInit(): void {
    if (this.enabled) {
      this.logger.log(
        'ingest scheduler enabled: poll_daily.py every 30 min 06:00-21:30, run_daily.py 11:00, run_rs_daily.py 11:15, run_gold_daily.sh 09:07',
      );
    } else {
      this.logger.warn('ingest scheduler disabled (set INGEST_SCHEDULER_ENABLED=true to run it)');
    }
  }

  // 11:00 — an hour after the legal 10:00 daily price-list publish mandate,
  // for the chains that print no update time (run_daily.py skips the ones
  // poll_daily.py covers). archive -> reseed stores -> parse -> new listings.
  @Cron('0 11 * * *', { name: 'ingest-run-daily' })
  async runDaily(): Promise<void> {
    if (!this.enabled) return;
    if (this.dailyRunning) {
      this.logger.warn('run_daily.py already queued or running — skipping this trigger');
      return;
    }
    this.dailyRunning = true;
    try {
      await this.inMkQueue(() => this.runScript('run_daily.py', 'run_daily.log'));
    } finally {
      this.dailyRunning = false;
    }
  }

  // every 30 min from 06:00 to 21:30: probes the chains that print an
  // update time and ingests each one whose list for today is out
  // (docs/chain-freshness.md); a poll with nothing new takes a few seconds.
  // They publish 04:00-13:20, so nothing is polled at night. A poll still
  // queued or running (a Spar archive takes ~40 min) makes the next skip.
  @Cron('*/30 6-21 * * *', { name: 'ingest-poll-daily' })
  async pollDaily(): Promise<void> {
    if (!this.enabled) return;
    if (this.pollRunning) return;
    this.pollRunning = true;
    try {
      await this.inMkQueue(() => this.runScript('poll_daily.py', 'poll_daily.log'));
    } finally {
      this.pollRunning = false;
    }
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
  @Cron('15 11 * * *', { name: 'ingest-run-rs-daily' })
  async runRsDaily(): Promise<void> {
    if (!this.enabled) return;
    if (this.rsDailyRunning) {
      this.logger.warn('run_rs_daily.py already in progress — skipping this trigger');
      return;
    }
    this.rsDailyRunning = true;
    try {
      await this.runScript('run_rs_daily.py', 'run_rs_daily.log');
    } finally {
      this.rsDailyRunning = false;
    }
  }

  // 09:07, after Gemini's free quota resets at 09:00. Gold sync, merges,
  // cleanups, quality report and a snapshot; 1.5-6 hours. Not in the MK
  // queue: it would hold up the polls for hours, and it spends a different
  // Gemini model's quota than new_listings.py's silver. The script logs to
  // data/logs/gold_daily_<date>.log itself.
  @Cron('7 9 * * *', { name: 'ingest-run-gold-daily' })
  async runGoldDaily(): Promise<void> {
    if (!this.enabled) return;
    if (this.goldRunning) {
      this.logger.warn('run_gold_daily.sh still running — skipping this trigger');
      return;
    }
    this.goldRunning = true;
    try {
      await this.runScript('run_gold_daily.sh', 'gold_daily_scheduler.log', 'bash');
    } finally {
      this.goldRunning = false;
    }
  }

  private async runScript(script: string, logFile: string, runner?: 'bash'): Promise<void> {
    // defaults assume the monorepo's standard layout (services/api and
    // services/ingest as siblings) and that Nest starts from services/api/
    // (true for both `pnpm start:dev` and `node dist/main.js` run there) —
    // overridable via env for a deployment that doesn't match that shape.
    const ingestDir = resolve(
      this.config.get<string>('INGEST_DIR') ?? join(process.cwd(), '..', 'ingest'),
    );
    const logsDir = resolve(
      this.config.get<string>('INGEST_LOGS_DIR') ?? join(process.cwd(), '..', '..', 'data', 'logs'),
    );
    const uvBin = this.config.get<string>('INGEST_UV_BIN') ?? 'uv';

    await mkdir(logsDir, { recursive: true });
    const out = createWriteStream(join(logsDir, logFile), { flags: 'a' });

    this.logger.log(`starting ${script} (cwd=${ingestDir})`);
    await new Promise<void>((resolvePromise) => {
      // SMETKA_ACTOR makes services/ingest's db.connect() record the ingest
      // scheduler system user (not Claude Code) as created_by/updated_by.
      // PYTHONUNBUFFERED: Python buffers stdout written to a pipe, so the
      // log stayed empty until a run ended (or lost the tail on a crash)
      const [cmd, args] = runner === 'bash' ? ['bash', [script]] : [uvBin, ['run', script]];
      const child = spawn(cmd, args, {
        cwd: ingestDir,
        env: { ...process.env, SMETKA_ACTOR: 'ingest-scheduler', PYTHONUNBUFFERED: '1' },
      });
      child.stdout.pipe(out, { end: false });
      child.stderr.pipe(out, { end: false });
      child.on('close', (code) => {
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
  }
}
