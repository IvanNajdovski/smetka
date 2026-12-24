import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';

import { auditFindingsQuerySchema, resolveAuditFindingSchema } from '@smetka/validation';
import type { TAuditFindingsQuery, TResolveAuditFindingInput } from '@smetka/validation';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { AdminGuard } from '../../common/guards/admin.guard.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { GoldAuditService } from './gold-audit.service.js';

@Controller('admin/audit-findings')
@UseGuards(JwtAuthGuard, AdminGuard)
export class GoldAuditController {
  constructor(private readonly goldAuditService: GoldAuditService) {}

  /** paged open findings (To review -> Audit, a gold product's page); `blocker` is the kind */
  @Get()
  async list(@Query(new ZodValidationPipe(auditFindingsQuerySchema)) q: TAuditFindingsQuery) {
    return this.goldAuditService.list(q);
  }

  @Post(':id/resolve')
  async resolve(
    @CurrentUser() user: IAuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(resolveAuditFindingSchema)) body: TResolveAuditFindingInput,
  ) {
    return this.goldAuditService.resolve(id, body, user.sub);
  }
}
