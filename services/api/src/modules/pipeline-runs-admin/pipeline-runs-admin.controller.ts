import { Controller, Get, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';

import { AdminGuard } from '../../common/guards/admin.guard.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { PipelineRunsAdminService } from './pipeline-runs-admin.service.js';

const MAX_LIMIT = 200;

@Controller('admin/runs')
@UseGuards(JwtAuthGuard, AdminGuard)
export class PipelineRunsAdminController {
  constructor(private readonly runs: PipelineRunsAdminService) {}

  @Get('ingest')
  async ingest(
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @Query('job') job?: string,
    @Query('activeOnly') activeOnly?: string,
  ) {
    return this.runs.ingestRuns(this.limit(limit), this.offset(offset), job || undefined, activeOnly === 'true');
  }

  @Get('silver')
  async silver(@Query('limit') limit?: string, @Query('offset') offset?: string) {
    return this.runs.silverRuns(this.limit(limit), this.offset(offset));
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

  @Get('gold')
  async gold(@Query('limit') limit?: string, @Query('offset') offset?: string) {
    return this.runs.goldRuns(this.limit(limit), this.offset(offset));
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
