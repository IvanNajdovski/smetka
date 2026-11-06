import { Controller, Get, Query, UseGuards } from '@nestjs/common';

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

  @Get('gold')
  async gold(@Query('limit') limit?: string, @Query('offset') offset?: string) {
    return this.runs.goldRuns(this.limit(limit), this.offset(offset));
  }

  private limit(raw: string | undefined): number {
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), MAX_LIMIT) : 30;
  }

  private offset(raw: string | undefined): number {
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }
}
