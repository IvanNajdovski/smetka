import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';

import { adminListQuerySchema, linkGoldListingSchema,
  splitGoldListingsSchema,
  type TSplitGoldListingsInput, updateAdminGoldSchema } from '@smetka/validation';
import type { TAdminListQuery, TLinkGoldListingInput, TUpdateAdminGoldInput } from '@smetka/validation';

import { AdminGuard } from '../../common/guards/admin.guard.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { GoldAdminService } from './gold-admin.service.js';

/** the admin's Gold page. Images stay on admin/catalog/products/:id/images… */
@Controller('admin/gold')
@UseGuards(JwtAuthGuard, AdminGuard)
export class GoldAdminController {
  constructor(private readonly gold: GoldAdminService) {}

  @Get()
  list(@Query(new ZodValidationPipe(adminListQuerySchema)) query: TAdminListQuery) {
    return this.gold.list(query);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.gold.get(id);
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(updateAdminGoldSchema)) body: TUpdateAdminGoldInput) {
    return this.gold.update(id, body);
  }

  @Get(':id/link-check/:silverId')
  linkCheck(@Param('id', ParseUUIDPipe) id: string, @Param('silverId', ParseUUIDPipe) silverId: string) {
    return this.gold.linkCheck(id, silverId);
  }

  @Post(':id/members')
  link(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(linkGoldListingSchema)) body: TLinkGoldListingInput) {
    return this.gold.link(id, body.silverProductId);
  }

  @Post(':id/split')
  split(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(splitGoldListingsSchema)) body: TSplitGoldListingsInput) {
    return this.gold.split(id, body.silverProductIds);
  }

  @Delete(':id/members/:silverId')
  unlink(@Param('id', ParseUUIDPipe) id: string, @Param('silverId', ParseUUIDPipe) silverId: string) {
    return this.gold.unlink(id, silverId);
  }
}
