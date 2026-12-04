import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';

import { resolveAuditFindingSchema, reviewQueueQuerySchema } from '@smetka/validation';
import type { TResolveAuditFindingInput, TReviewQueueQuery } from '@smetka/validation';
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

  /** paged open findings (To review -> Audit); `blocker` is the kind */
  @Get()
  async list(@Query(new ZodValidationPipe(reviewQueueQuerySchema)) q: TReviewQueueQuery) {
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
