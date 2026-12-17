import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';

import { adminCollectionOverrideSchema, adminCollectionProductsQuerySchema, collectionSlugParamSchema } from '@smetka/validation';
import type { TAdminCollectionOverride, TAdminCollectionProductsQuery } from '@smetka/validation';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { AdminGuard } from '../../common/guards/admin.guard.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { CollectionsAdminService } from './collections-admin.service.js';

/** the seasonal collections' rules and the admin's corrections to them */
@Controller('admin/collections')
@UseGuards(JwtAuthGuard, AdminGuard)
export class CollectionsAdminController {
  constructor(private readonly collectionsAdminService: CollectionsAdminService) {}

  @Get()
  async list() {
    return this.collectionsAdminService.list();
  }

  /** one collection's products, paged in SQL: what it shows, what was added or taken out, or any product (to add) */
  @Get(':slug/products')
  async products(
    @Param('slug', new ZodValidationPipe(collectionSlugParamSchema)) slug: string,
    @Query(new ZodValidationPipe(adminCollectionProductsQuerySchema)) query: TAdminCollectionProductsQuery,
  ) {
    return this.collectionsAdminService.products(slug, query);
  }

  /** add a product (included true) or take one out (false) */
  @Post(':slug/products/:goldProductId')
  async override(
    @Param('slug', new ZodValidationPipe(collectionSlugParamSchema)) slug: string,
    @Param('goldProductId', ParseUUIDPipe) goldProductId: string,
    @Body(new ZodValidationPipe(adminCollectionOverrideSchema)) body: TAdminCollectionOverride,
    @CurrentUser() user: IAuthenticatedUser,
  ) {
    return this.collectionsAdminService.setOverride(slug, goldProductId, body.included, user.sub);
  }

  /** drop the correction: the rule decides again */
  @Delete(':slug/products/:goldProductId')
  @HttpCode(204)
  async clear(
    @Param('slug', new ZodValidationPipe(collectionSlugParamSchema)) slug: string,
    @Param('goldProductId', ParseUUIDPipe) goldProductId: string,
  ) {
    await this.collectionsAdminService.clearOverride(slug, goldProductId);
  }
}
