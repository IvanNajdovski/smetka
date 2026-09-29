import { BadRequestException, Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';

import { CategoryReviewKindEnum, MergeCandidateStatusEnum } from '@smetka/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { AdminGuard } from '../../common/guards/admin.guard.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { CategoryReviewService } from './category-review.service.js';

@Controller('admin/category-candidates')
@UseGuards(JwtAuthGuard, AdminGuard)
export class CategoryReviewController {
  constructor(private readonly categoryReviewService: CategoryReviewService) {}

  @Get()
  async list(@Query('status') status?: MergeCandidateStatusEnum, @Query('kind') kind?: CategoryReviewKindEnum) {
    return this.categoryReviewService.list(status, kind);
  }

  /** declared before ':id/approve' so "bulk-approve" is never read as an id */
  @Post('bulk-approve')
  async bulkApprove(@CurrentUser() user: IAuthenticatedUser, @Body() body: { kind?: CategoryReviewKindEnum }) {
    if (!body?.kind || !Object.values(CategoryReviewKindEnum).includes(body.kind)) {
      throw new BadRequestException('kind is required');
    }
    return this.categoryReviewService.bulkApprove(body.kind, user.sub);
  }

  @Post(':id/approve')
  async approve(@CurrentUser() user: IAuthenticatedUser, @Param('id') id: string) {
    return this.categoryReviewService.approve(id, user.sub);
  }

  @Post(':id/reject')
  async reject(@CurrentUser() user: IAuthenticatedUser, @Param('id') id: string) {
    return this.categoryReviewService.reject(id, user.sub);
  }
}
