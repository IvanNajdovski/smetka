import { join } from 'node:path';

import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards, UseInterceptors } from '@nestjs/common';

import type { FastifyRequest } from 'fastify';

import { adminListQuerySchema, updateChainSchema, updateStoreLocationSchema, updateStoreMallSchema, updateStoreStatusSchema } from '@smetka/validation';
import type { TAdminListQuery, TUpdateChainInput, TUpdateStoreLocationInput, TUpdateStoreMallInput, TUpdateStoreStatusInput } from '@smetka/validation';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  removeOtherVersions,
  saveResizedImage,
  saveSanitizedSvg,
} from '../../common/storage/image-storage.helpers.js';
import { detectImageMimeType } from '../../common/storage/jxl-decode.helpers.js';
import { deleteFromR2, mirrorToR2, uploadedImageUrl } from '../../common/storage/r2-mirror.helpers.js';
import { AdminGuard } from '../../common/guards/admin.guard.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { LogoToneInterceptor } from '../../common/logo-tone/logo-tone.interceptor.js';
import { LogoToneService } from '../../common/logo-tone/logo-tone.service.js';
import { logoFileNeedsDarkPlate } from '../../common/storage/logo-tone.helpers.js';
import { ChainsAdminService } from './chains-admin.service.js';

// same repo-root data/ convention as catalog-admin's brand uploads.
const UPLOADS_DIR = join(process.cwd(), '..', '..', 'data', 'uploads', 'chains');
const MAX_DIMENSION_PX = { logo: 512, image: 1600 } as const;
// the small copy saved beside each raster upload (`<name>-thumb.webp`),
// for lists; SVGs scale on their own and get none.
const THUMB_DIMENSION_PX = { logo: 128, image: 320 } as const;

// marks logos drawn for a dark plate (logoOnDark) in every response
@UseInterceptors(LogoToneInterceptor)
@Controller('admin/chains')
@UseGuards(JwtAuthGuard, AdminGuard)
export class ChainsAdminController {
  constructor(
    private readonly chainsAdminService: ChainsAdminService,
    private readonly logoTones: LogoToneService,
  ) {}

  @Get()
  async list() {
    return this.chainsAdminService.list();
  }

  @Get('page')
  async page(@Query(new ZodValidationPipe(adminListQuerySchema)) query: TAdminListQuery) {
    return this.chainsAdminService.page(query);
  }

  // the chain page: its stores with hours and open/closed status
  @Get(':slug/stores')
  async stores(@Param('slug') slug: string, @Query(new ZodValidationPipe(adminListQuerySchema)) query: TAdminListQuery) {
    return this.chainsAdminService.stores(slug, query);
  }

  @Patch('stores/:storeId/status')
  async setStoreStatus(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Body(new ZodValidationPipe(updateStoreStatusSchema)) body: TUpdateStoreStatusInput,
  ) {
    return this.chainsAdminService.setStoreStatus(storeId, body);
  }

  @Patch('stores/:storeId/location')
  async setStoreLocation(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Body(new ZodValidationPipe(updateStoreLocationSchema)) body: TUpdateStoreLocationInput,
  ) {
    return this.chainsAdminService.setStoreLocation(storeId, body);
  }

  @Patch('stores/:storeId/mall')
  async setStoreMall(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Body(new ZodValidationPipe(updateStoreMallSchema)) body: TUpdateStoreMallInput,
  ) {
    return this.chainsAdminService.setStoreMall(storeId, body);
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body(new ZodValidationPipe(updateChainSchema)) body: TUpdateChainInput) {
    return this.chainsAdminService.update(id, body);
  }

  @Post(':id/ingest')
  async queueIngest(@Param('id') id: string) {
    return this.chainsAdminService.queueIngest(id);
  }

  @Post(':id/ingest/stop')
  async stopIngest(@Param('id') id: string) {
    return this.chainsAdminService.stopIngest(id);
  }

  @Post(':id/logo')
  async uploadLogo(@Param('id') id: string, @Req() req: FastifyRequest) {
    return this.uploadAsset(id, req, 'logo', 'logoUrl');
  }

  // identical shape to CatalogAdminController's own uploadBrandAsset —
  // same filename-includes-kind fix, same SVG-vs-raster branch. Kept
  // duplicated rather than shared: the two controllers point at different
  // UPLOADS_DIR/service, and this is the only place either does so.
  private async uploadAsset(id: string, req: FastifyRequest, kind: 'logo', field: 'logoUrl') {
    const file = await req.file();
    if (!file) {
      throw new BadRequestException('No file uploaded');
    }
    const buffer = await file.toBuffer();
    const mimetype = detectImageMimeType(buffer, file.mimetype);
    if (!ALLOWED_IMAGE_MIME_TYPES.has(mimetype)) {
      throw new BadRequestException(`Unsupported image type: ${mimetype}`);
    }
    const stored =
      mimetype === 'image/svg+xml'
        ? await saveSanitizedSvg(buffer, UPLOADS_DIR, `${id}-${kind}`)
        : await saveResizedImage(buffer, UPLOADS_DIR, `${id}-${kind}`, MAX_DIMENSION_PX[kind], THUMB_DIMENSION_PX[kind]);
    const onR2 = await mirrorToR2('chains', UPLOADS_DIR, stored.files);
    // a logo in light ink on transparency gets a dark plate on the site
    const logoOnDark = kind === 'logo' ? await logoFileNeedsDarkPlate(join(UPLOADS_DIR, stored.filename)) : undefined;
    const updated = await this.chainsAdminService.updateAsset(id, field, uploadedImageUrl('chains', stored.filename, onR2), logoOnDark);
    this.logoTones.invalidate();
    // the old version goes only once nothing points at it any more
    await deleteFromR2('chains', await removeOtherVersions(UPLOADS_DIR, `${id}-${kind}`, stored.files));
    return updated;
  }
}
