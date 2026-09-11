import { join } from 'node:path';

import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

import {
  assignCategorySchema,
  attachAliasSchema,
  mergeBrandsSchema,
  mergeProductsSchema,
  updateBrandSchema,
} from '@smetka/validation';
import type {
  TAssignCategoryInput,
  TAttachAliasInput,
  TMergeBrandsInput,
  TMergeProductsInput,
  TUpdateBrandInput,
} from '@smetka/validation';
import { ALLOWED_IMAGE_MIME_TYPES, saveResizedImage, saveSanitizedSvg } from '../../common/storage/image-storage.helpers.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { AdminGuard } from '../../common/guards/admin.guard.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { CatalogAdminService } from './catalog-admin.service.js';

// same repo-root data/ convention as services/ingest's own archive/
// snapshots/logs dirs (see root .gitignore) — process.cwd() is
// services/api when run via its own start:dev/start script.
const UPLOADS_DIR = join(process.cwd(), '..', '..', 'data', 'uploads', 'brands');
// logos are the clean brand mark (favicon-style, small) — same cap
// preprop's own avatar uploads use; images are broader photography and
// get real room, same cap preprop's property-photo uploads use.
const MAX_DIMENSION_PX = { logo: 512, image: 1600 } as const;

@Controller('admin/catalog')
@UseGuards(JwtAuthGuard, AdminGuard)
export class CatalogAdminController {
  constructor(private readonly catalogAdminService: CatalogAdminService) {}

  @Get('categories')
  async listCategories() {
    return this.catalogAdminService.listCategories();
  }

  @Get('categories/:id/suggestions')
  async categorySuggestions(@Param('id') id: string, @Query('limit') limit?: string) {
    return this.catalogAdminService.categorySuggestions(id, limit ? Number(limit) : undefined);
  }

  @Get('products/:id/similar')
  async similarProducts(@Param('id') id: string, @Query('limit') limit?: string) {
    return this.catalogAdminService.similarProducts(id, limit ? Number(limit) : undefined);
  }

  @Get('products')
  async listProducts(
    @Query('categoryId') categoryId?: string,
    @Query('subcategoryIds') subcategoryIds?: string,
    @Query('search') search?: string,
    @Query('sizeValue') sizeValue?: string,
    @Query('sizeUnit') sizeUnit?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.catalogAdminService.listProducts({
      categoryId,
      subcategoryIds: subcategoryIds ? subcategoryIds.split(',').filter(Boolean) : undefined,
      search,
      sizeValue: sizeValue ? Number(sizeValue) : undefined,
      sizeUnit,
      limit: limit ? Number(limit) : undefined,
      offset: offset ? Number(offset) : undefined,
    });
  }

  @Get('unmatched')
  async searchUnmatched(
    @Query('chainId') chainId?: string,
    @Query('search') search?: string,
    @Query('limit') limit?: string,
  ) {
    return this.catalogAdminService.searchUnmatched({ chainId, search, limit: limit ? Number(limit) : undefined });
  }

  @Delete('products/:productId/aliases/:aliasId')
  async removeAlias(@Param('productId') productId: string, @Param('aliasId') aliasId: string) {
    return this.catalogAdminService.removeAlias(productId, aliasId);
  }

  @Post('products/:productId/aliases')
  async attachAlias(
    @Param('productId') productId: string,
    @Body(new ZodValidationPipe(attachAliasSchema)) body: TAttachAliasInput,
  ) {
    return this.catalogAdminService.attachAlias(productId, body);
  }

  @Post('products/merge')
  async mergeProducts(
    @CurrentUser() user: IAuthenticatedUser,
    @Body(new ZodValidationPipe(mergeProductsSchema)) body: TMergeProductsInput,
  ) {
    return this.catalogAdminService.mergeAdHoc(body.keeperProductId, body.memberProductIds, user.sub);
  }

  @Patch('products/:id/category')
  async assignCategory(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(assignCategorySchema)) body: TAssignCategoryInput,
  ) {
    return this.catalogAdminService.assignCategory(id, body.categoryId);
  }

  @Get('brands')
  async listBrands(
    @Query('search') search?: string,
    @Query('checkRelatedProducts') checkRelatedProducts?: string,
    @Query('missingWebsite') missingWebsite?: string,
    @Query('missingLogo') missingLogo?: string,
    @Query('missingImage') missingImage?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.catalogAdminService.listBrands({
      search,
      checkRelatedProducts: checkRelatedProducts === 'true' ? true : undefined,
      missingWebsite: missingWebsite === 'true' ? true : undefined,
      missingLogo: missingLogo === 'true' ? true : undefined,
      missingImage: missingImage === 'true' ? true : undefined,
      limit: limit ? Number(limit) : undefined,
      offset: offset ? Number(offset) : undefined,
    });
  }

  @Get('brands/count')
  async countBrands(
    @Query('search') search?: string,
    @Query('checkRelatedProducts') checkRelatedProducts?: string,
    @Query('missingWebsite') missingWebsite?: string,
    @Query('missingLogo') missingLogo?: string,
    @Query('missingImage') missingImage?: string,
  ) {
    const count = await this.catalogAdminService.countBrands({
      search,
      checkRelatedProducts: checkRelatedProducts === 'true' ? true : undefined,
      missingWebsite: missingWebsite === 'true' ? true : undefined,
      missingLogo: missingLogo === 'true' ? true : undefined,
      missingImage: missingImage === 'true' ? true : undefined,
    });
    return { count };
  }

  @Patch('brands/:id')
  async updateBrand(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateBrandSchema)) body: TUpdateBrandInput,
  ) {
    return this.catalogAdminService.updateBrand(id, body);
  }

  @Get('brands/:id/products')
  async brandProducts(@Param('id') id: string) {
    return this.catalogAdminService.getBrandProducts(id);
  }

  @Post('brands/merge')
  async mergeBrands(@Body(new ZodValidationPipe(mergeBrandsSchema)) body: TMergeBrandsInput) {
    return this.catalogAdminService.mergeBrands(body.keeperBrandId, body.memberBrandIds);
  }

  // @fastify/multipart is registered globally in main.ts — NestJS's own
  // FileInterceptor is Express-specific, so a Fastify app reads the
  // upload directly off the raw request via req.file() instead.
  @Post('brands/:id/logo')
  async uploadBrandLogo(@Param('id') id: string, @Req() req: FastifyRequest) {
    return this.uploadBrandAsset(id, req, 'logo', 'logoUrl');
  }

  @Post('brands/:id/image')
  async uploadBrandImage(@Param('id') id: string, @Req() req: FastifyRequest) {
    return this.uploadBrandAsset(id, req, 'image', 'imageUrl');
  }

  // shared by both upload endpoints — filename includes `kind` (logo vs
  // image) so uploading one doesn't silently overwrite the other's file
  // on disk (a real near-miss caught before shipping: both endpoints
  // originally would have written to the same `${id}${ext}` path).
  private async uploadBrandAsset(
    id: string,
    req: FastifyRequest,
    kind: 'logo' | 'image',
    field: 'logoUrl' | 'imageUrl',
  ) {
    const file = await req.file();
    if (!file) {
      throw new BadRequestException('No file uploaded');
    }
    if (!ALLOWED_IMAGE_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException(`Unsupported image type: ${file.mimetype}`);
    }
    const buffer = await file.toBuffer();
    // SVG skips the raster pipeline entirely (sharp can't meaningfully
    // "resize" a vector — see image-storage.helpers.ts) and instead goes
    // through sanitize-html to strip scripting/external-reference risk
    // before being stored as-is; every other format is always re-encoded
    // to webp (ported from preprop) regardless of its original
    // format/extension — a high-res upload is auto-shrunk to a sane cap
    // rather than stored as-is.
    const filename =
      file.mimetype === 'image/svg+xml'
        ? await saveSanitizedSvg(buffer, UPLOADS_DIR, `${id}-${kind}`)
        : await saveResizedImage(buffer, UPLOADS_DIR, `${id}-${kind}`, MAX_DIMENSION_PX[kind]);
    // relative path, not a full URL — the API doesn't know its own public
    // base URL reliably; apps/web prefixes this with NEXT_PUBLIC_API_URL
    // when rendering, same as every other API-served asset reference.
    return this.catalogAdminService.updateBrandAsset(id, field, `/uploads/brands/${filename}`);
  }
}
