import { BadRequestException, Controller, Get, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';

import { allRunsQuerySchema, pipelineRunsQuerySchema, runsDayQuerySchema } from '@smetka/validation';
import type { TAllRunsQuery, TPipelineRunsQuery, TRunsDayQuery } from '@smetka/validation';

import { AdminGuard } from '../../common/guards/admin.guard.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { PipelineRunsAdminService } from './pipeline-runs-admin.service.js';

const MAX_LIMIT = 200;

@Controller('admin/runs')
@UseGuards(JwtAuthGuard, AdminGuard)
export class PipelineRunsAdminController {
  constructor(private readonly runs: PipelineRunsAdminService) {}

  @Get()
  async all(@Query(new ZodValidationPipe(allRunsQuerySchema)) query: TAllRunsQuery) {
    return this.runs.allRuns(query);
  }

  @Get('day')
  async day(@Query(new ZodValidationPipe(runsDayQuerySchema)) query: TRunsDayQuery) {
    return this.runs.day(query.day);
  }

  @Get('ingest')
  async ingest(@Query(new ZodValidationPipe(pipelineRunsQuerySchema)) query: TPipelineRunsQuery) {
    return this.runs.ingestRuns(query);
  }

  @Get('silver')
  async silver(@Query(new ZodValidationPipe(pipelineRunsQuerySchema)) query: TPipelineRunsQuery) {
    return this.runs.silverRuns(query);
  }

  @Get('silver/:id/items')
  async silverItems(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.runs.silverRunItems(id, this.limit(limit, 100), this.offset(offset));
  }

  @Get('gold/:id/items')
  async goldItems(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @Query('kind') kind?: string,
  ) {
    return this.runs.goldRunItems(id, this.limit(limit, 100), this.offset(offset), kind || undefined);
  }

  @Get('ingest/:id/chains/:chain/stores')
  async ingestChainStores(@Param('id', ParseUUIDPipe) id: string, @Param('chain') chain: string) {
    if (!/^[a-z0-9_]{1,32}$/.test(chain)) throw new BadRequestException('Bad chain');
    return this.runs.ingestChainStores(id, chain);
  }

  @Get('gold')
  async gold(@Query(new ZodValidationPipe(pipelineRunsQuerySchema)) query: TPipelineRunsQuery) {
    return this.runs.goldRuns(query);
  }

  private limit(raw: string | undefined, fallback = 30): number {
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), MAX_LIMIT) : fallback;
  }

  private offset(raw: string | undefined): number {
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }
}
