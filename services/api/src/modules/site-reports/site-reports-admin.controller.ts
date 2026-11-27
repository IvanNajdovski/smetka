import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query, UseGuards } from '@nestjs/common';

import {
  listReportsQuerySchema,
  updateReportSchema,
  type TListReportsQueryInput,
  type TUpdateReportInput,
} from '@smetka/validation';
import type { ReportStatusEnum } from '@smetka/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { AdminGuard } from '../../common/guards/admin.guard.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { SiteReportsService } from './site-reports.service.js';

@Controller('admin/reports')
@UseGuards(JwtAuthGuard, AdminGuard)
export class SiteReportsAdminController {
  constructor(private readonly siteReportsService: SiteReportsService) {}

  @Get()
  async list(@Query(new ZodValidationPipe(listReportsQuerySchema)) query: TListReportsQueryInput) {
    return this.siteReportsService.list(query);
  }

  @Patch(':id')
  async setStatus(
    @CurrentUser() user: IAuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(updateReportSchema)) body: TUpdateReportInput,
  ) {
    return this.siteReportsService.setStatus(id, body.status as ReportStatusEnum, user.sub);
  }
}
