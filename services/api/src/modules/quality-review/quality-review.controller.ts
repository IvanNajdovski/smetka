import { BadRequestException, Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';

import {
  GoldReviewModeEnum,
  QualityReviewLayerEnum,
  QualityReviewVerdictEnum,
  SilverReviewModeEnum,
} from '@smetka/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { AdminGuard } from '../../common/guards/admin.guard.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { QualityReviewService } from './quality-review.service.js';

const MAX_LIMIT = 100;

@Controller('admin/review')
@UseGuards(JwtAuthGuard, AdminGuard)
export class QualityReviewController {
  constructor(private readonly qualityReviewService: QualityReviewService) {}

  @Get('gold')
  async sampleGold(
    @Query('mode') mode?: GoldReviewModeEnum,
    @Query('chain') chain?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    const picked = mode && Object.values(GoldReviewModeEnum).includes(mode) ? mode : GoldReviewModeEnum.Random;
    return this.qualityReviewService.sampleGold(picked, chain || undefined, this.limit(limit, 20), this.offset(offset));
  }

  @Get('silver')
  async sampleSilver(
    @Query('mode') mode?: SilverReviewModeEnum,
    @Query('chain') chain?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @Query('search') search?: string,
  ) {
    const picked = mode && Object.values(SilverReviewModeEnum).includes(mode) ? mode : SilverReviewModeEnum.Random;
    const term = search?.slice(0, 200) || undefined;
    return this.qualityReviewService.sampleSilver(picked, chain || undefined, this.limit(limit, 30), this.offset(offset), term);
  }

  @Get('counts')
  async counts() {
    return this.qualityReviewService.reviewCounts();
  }

  @Post('silver/:id/category')
  async setSilverCategory(
    @CurrentUser() user: IAuthenticatedUser,
    @Param('id') id: string,
    @Body() body: { categoryId?: string },
  ) {
    if (!body?.categoryId) {
      throw new BadRequestException('categoryId is required');
    }
    return this.qualityReviewService.setSilverCategory(id, body.categoryId, user.sub);
  }

  @Post(':layer/:id')
  async markReviewed(
    @CurrentUser() user: IAuthenticatedUser,
    @Param('layer') layer: QualityReviewLayerEnum,
    @Param('id') id: string,
    @Body() body: { verdict?: QualityReviewVerdictEnum; note?: string },
  ) {
    if (!Object.values(QualityReviewLayerEnum).includes(layer)) {
      throw new BadRequestException('layer must be gold or silver');
    }
    if (!body?.verdict || !Object.values(QualityReviewVerdictEnum).includes(body.verdict)) {
      throw new BadRequestException('verdict must be ok or wrong');
    }
    return this.qualityReviewService.markReviewed(layer, id, body.verdict, user.sub, body.note?.slice(0, 400));
  }

  private offset(raw: string | undefined): number {
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }

  private limit(raw: string | undefined, fallback: number): number {
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_LIMIT) : fallback;
  }
}
