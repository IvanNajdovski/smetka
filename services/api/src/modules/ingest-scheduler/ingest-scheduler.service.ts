import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';

/**
 * Spawns services/ingest's own scripts on a schedule — this is the ONLY
 * thing this module does; all real pipeline logic (archiving, parsing,
 * LLM matching/categorization/audits) stays in Python, in services/ingest,
 * completely unaware NestJS is the one calling it now. Replaces the plain
 * OS crontab this repo ran with briefly (2026-08-31) once it was decided
 * the backend, not the host machine, should own scheduling once deployed —
 * see services/ingest/README.md's "Automation" section for the history and
 * why the two jobs stay on separate schedules rather than one combined run.
 */
@Injectable()
export class IngestSchedulerService {
  private readonly logger = new Logger(IngestSchedulerService.name);
  private dailyRunning = false;
  private llmPipelineRunning = false;
  private rsDailyRunning = false;

  constructor(private readonly config: ConfigService) {}

  // 10:35 — right after the legal 10:00 daily price-list publish mandate.
  // Cheap: archive -> reseed stores -> parse -> backfill known aliases/
  // categories, no LLM calls, safe to run unattended every day.
  @Cron('35 10 * * *', { name: 'ingest-run-daily' })
  async runDaily(): Promise<void> {
    if (this.dailyRunning) {
      this.logger.warn('run_daily.py already in progress — skipping this trigger');
      return;
    }
    this.dailyRunning = true;
    try {
      await this.runScript('run_daily.py', 'run_daily.log');
    } finally {
      this.dailyRunning = false;
    }
  }

  // 12:00 — 90 minutes after the daily job, giving archive+parse room to
  // finish first. Costs real LLM API quota/time (can run for hours) — see
  // run_llm_pipeline.py's own docstring for why every step inside it is
  // independently resumable, so a run cut short by quota or a crash here
  // just means less progress, never lost work.
  @Cron('0 12 * * *', { name: 'ingest-run-llm-pipeline' })
  async runLlmPipeline(): Promise<void> {
    if (this.llmPipelineRunning) {
      this.logger.warn('run_llm_pipeline.py already in progress — skipping this trigger');
      return;
    }
    this.llmPipelineRunning = true;
    try {
      await this.runScript('run_llm_pipeline.py', 'run_llm_pipeline.log');
    } finally {
      this.llmPipelineRunning = false;
    }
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

  private async runScript(script: string, logFile: string): Promise<void> {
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
      const child = spawn(uvBin, ['run', script], { cwd: ingestDir });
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
