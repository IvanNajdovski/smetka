import { Inject, Injectable } from '@nestjs/common';

import { and, desc, eq, gt, ne, or } from 'drizzle-orm';

import type {
  IGoldRun,
  IIngestRun,
  IIngestRunChain,
  IGoldRunStep,
  ISilverRun,
  IngestJobEnum,
  PipelineRunStatusEnum,
} from '@smetka/shared-types';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { goldRuns, ingestRuns, silverRuns } from '../database/schema.js';

/** Reads the pipeline run tables for /admin/runs. Written by
 *  IngestSchedulerService and services/ingest's run_log.py; read-only here. */
@Injectable()
export class PipelineRunsAdminService {
  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  /** `activeOnly` drops the half-hourly polls that found nothing to ingest
   *  and didn't fail (most of them). */
  async ingestRuns(limit: number, offset: number, job?: string, activeOnly = false): Promise<IIngestRun[]> {
    const filters = [
      job ? eq(ingestRuns.job, job) : undefined,
      activeOnly ? or(gt(ingestRuns.ingestedCount, 0), ne(ingestRuns.status, 'ok')) : undefined,
    ].filter((f) => f !== undefined);
    const rows = await this.db
      .select()
      .from(ingestRuns)
      .where(filters.length ? and(...filters) : undefined)
      .orderBy(desc(ingestRuns.startedAt))
      .limit(limit)
      .offset(offset);
    return rows.map((r) => ({
      id: r.id,
      job: r.job as IngestJobEnum,
      startedAt: r.startedAt.toISOString(),
      finishedAt: r.finishedAt?.toISOString() ?? null,
      status: r.status as PipelineRunStatusEnum,
      exitCode: r.exitCode,
      chains: r.chains as IIngestRunChain[],
      ingestedCount: r.ingestedCount,
      logFile: r.logFile,
    }));
  }

  async silverRuns(limit: number, offset: number): Promise<ISilverRun[]> {
    const rows = await this.db
      .select()
      .from(silverRuns)
      .orderBy(desc(silverRuns.startedAt))
      .limit(limit)
      .offset(offset);
    return rows.map((r) => ({
      id: r.id,
      ingestRunId: r.ingestRunId,
      day: r.day,
      untilDay: r.untilDay,
      startedAt: r.startedAt.toISOString(),
      finishedAt: r.finishedAt?.toISOString() ?? null,
      status: r.status as PipelineRunStatusEnum,
      listingsFound: r.listingsFound,
      perChain: r.perChain as Record<string, number>,
      silverCreated: r.silverCreated,
      pricesLinked: r.pricesLinked,
      stillWithout: r.stillWithout,
      chainsLeft: r.chainsLeft,
      errors: r.errors,
      reportFile: r.reportFile,
    }));
  }

  async goldRuns(limit: number, offset: number): Promise<IGoldRun[]> {
    const rows = await this.db
      .select()
      .from(goldRuns)
      .orderBy(desc(goldRuns.startedAt))
      .limit(limit)
      .offset(offset);
    return rows.map((r) => ({
      id: r.id,
      startedAt: r.startedAt.toISOString(),
      finishedAt: r.finishedAt?.toISOString() ?? null,
      status: r.status as PipelineRunStatusEnum,
      exitCode: r.exitCode,
      steps: r.steps as IGoldRunStep[],
      syncAborted: r.syncAborted,
      goldCreated: r.goldCreated,
      silverLinked: r.silverLinked,
      multiChain: r.multiChain as Record<string, number> | null,
      qualityReport: r.qualityReport,
      snapshotFile: r.snapshotFile,
      logFile: r.logFile,
    }));
  }
}
