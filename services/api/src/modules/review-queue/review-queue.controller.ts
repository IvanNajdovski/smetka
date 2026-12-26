import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';

import {
  resolveCategoryConflictSchema,
  resolveEnglishNameSchema,
  resolveProductNameSchema,
  resolveListingCheckSchema,
  resolveSizeReviewSchema,
  resolveTaxNumberSchema,
  reviewQueueQuerySchema,
  setStoreHoursSchema,
} from '@smetka/validation';
import type {
  TResolveCategoryConflictInput,
  TResolveEnglishNameInput,
  TResolveProductNameInput,
  TResolveListingCheckInput,
  TResolveSizeReviewInput,
  TResolveTaxNumberInput,
  TReviewQueueQuery,
  TSetStoreHoursInput,
} from '@smetka/validation';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { AdminGuard } from '../../common/guards/admin.guard.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { ReviewQueueService } from './review-queue.service.js';

const MAX_LIMIT = 100;

@Controller('admin/to-review')
@UseGuards(JwtAuthGuard, AdminGuard)
export class ReviewQueueController {
  constructor(private readonly reviewQueueService: ReviewQueueService) {}

  @Get('counts')
  async counts() {
    return this.reviewQueueService.counts();
  }

  @Get('categories')
  async categoryConflicts(@Query('limit') limit?: string, @Query('offset') offset?: string) {
    return this.reviewQueueService.categoryConflicts(this.limit(limit, 20), this.offset(offset));
  }

  @Post('categories/:goldProductId')
  async resolveCategoryConflict(
    @CurrentUser() user: IAuthenticatedUser,
    @Param('goldProductId', ParseUUIDPipe) goldProductId: string,
    @Body(new ZodValidationPipe(resolveCategoryConflictSchema)) body: TResolveCategoryConflictInput,
  ) {
    return this.reviewQueueService.resolveCategoryConflict(goldProductId, body.categoryId, user.sub);
  }

  @Get('english-names')
  async englishNames(@Query(new ZodValidationPipe(reviewQueueQuerySchema)) query: TReviewQueueQuery) {
    return this.reviewQueueService.englishNames(query);
  }

  @Post('english-names/:id')
  async resolveEnglishName(
    @CurrentUser() user: IAuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(resolveEnglishNameSchema)) body: TResolveEnglishNameInput,
  ) {
    return this.reviewQueueService.resolveEnglishName(id, user.sub, body.canonicalNameEn);
  }

  @Get('names')
  async productNames(@Query(new ZodValidationPipe(reviewQueueQuerySchema)) query: TReviewQueueQuery) {
    return this.reviewQueueService.productNames(query);
  }

  @Post('names/:id')
  async resolveProductName(
    @CurrentUser() user: IAuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(resolveProductNameSchema)) body: TResolveProductNameInput,
  ) {
    return this.reviewQueueService.resolveProductName(id, user.sub, body.canonicalName);
  }

  @Get('sizes')
  async sizeReviews(@Query('limit') limit?: string, @Query('offset') offset?: string) {
    return this.reviewQueueService.sizeReviews(this.limit(limit, 20), this.offset(offset));
  }

  @Post('sizes/:goldProductId')
  async resolveSizeReview(
    @CurrentUser() user: IAuthenticatedUser,
    @Param('goldProductId', ParseUUIDPipe) goldProductId: string,
    @Body(new ZodValidationPipe(resolveSizeReviewSchema)) body: TResolveSizeReviewInput,
  ) {
    return this.reviewQueueService.resolveSizeReview(goldProductId, body, user.sub);
  }

  @Get('listings')
  async listingChecks(@Query(new ZodValidationPipe(reviewQueueQuerySchema)) query: TReviewQueueQuery) {
    return this.reviewQueueService.listingChecks(query);
  }

  @Post('listings/:silverProductId')
  async resolveListingCheck(
    @CurrentUser() user: IAuthenticatedUser,
    @Param('silverProductId', ParseUUIDPipe) silverProductId: string,
    @Body(new ZodValidationPipe(resolveListingCheckSchema)) body: TResolveListingCheckInput,
  ) {
    return this.reviewQueueService.resolveListingCheck(silverProductId, body, user.sub);
  }

  @Get('held-gold')
  async heldGold(@Query(new ZodValidationPipe(reviewQueueQuerySchema)) query: TReviewQueueQuery) {
    return this.reviewQueueService.heldGold(query);
  }

  // To review > Tax numbers: read on receipts whose chain the shop name gave
  @Get('tax-numbers')
  async taxNumbers(@Query(new ZodValidationPipe(reviewQueueQuerySchema)) query: TReviewQueueQuery) {
    return this.reviewQueueService.taxNumbers(query);
  }

  @Post('tax-numbers')
  async resolveTaxNumber(@Body(new ZodValidationPipe(resolveTaxNumberSchema)) body: TResolveTaxNumberInput) {
    return this.reviewQueueService.resolveTaxNumber(body);
  }

  // To review > Store hours: the chain's, Google's and a person's week per store
  @Get('store-hours')
  async storeHours(@Query(new ZodValidationPipe(reviewQueueQuerySchema)) query: TReviewQueueQuery) {
    return this.reviewQueueService.storeHours(query);
  }

  @Post('store-hours/:storeId')
  async setStoreHours(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Body(new ZodValidationPipe(setStoreHoursSchema)) body: TSetStoreHoursInput,
  ) {
    return this.reviewQueueService.setStoreHours(storeId, body);
  }

  private limit(raw: string | undefined, fallback: number): number {
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_LIMIT) : fallback;
  }

  private offset(raw: string | undefined): number {
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }
}
