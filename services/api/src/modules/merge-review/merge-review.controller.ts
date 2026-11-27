import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';

import { approveMergeCandidateSchema, reviewQueueQuerySchema } from '@smetka/validation';
import type { TApproveMergeCandidateInput, TReviewQueueQuery } from '@smetka/validation';
import { MergeCandidateStatusEnum } from '@smetka/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { AdminGuard } from '../../common/guards/admin.guard.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { MergeReviewService } from './merge-review.service.js';

@Controller('admin/merge-candidates')
@UseGuards(JwtAuthGuard, AdminGuard)
export class MergeReviewController {
  constructor(private readonly mergeReviewService: MergeReviewService) {}

  @Get()
  async list(@Query('status') status?: MergeCandidateStatusEnum) {
    return this.mergeReviewService.list(status);
  }

  /** paged pending queue (To review -> Duplicates) */
  @Get('pending')
  async pending(@Query(new ZodValidationPipe(reviewQueueQuerySchema)) q: TReviewQueueQuery) {
    return this.mergeReviewService.pending(q);
  }

  @Get('products/:productId/aliases')
  async productAliases(@Param('productId') productId: string) {
    return this.mergeReviewService.productAliases(productId);
  }

  @Post(':id/approve')
  async approve(
    @CurrentUser() user: IAuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(approveMergeCandidateSchema)) body: TApproveMergeCandidateInput,
  ) {
    return this.mergeReviewService.approve(id, body.keeperProductId, body.memberProductIds, user.sub);
  }

  @Post(':id/reject')
  async reject(@CurrentUser() user: IAuthenticatedUser, @Param('id') id: string) {
    return this.mergeReviewService.reject(id, user.sub);
  }
}
