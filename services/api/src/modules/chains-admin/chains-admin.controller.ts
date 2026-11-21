import { join } from 'node:path';

import { BadRequestException, Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

import { updateChainSchema } from '@smetka/validation';
import type { TUpdateChainInput } from '@smetka/validation';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  removeOtherVersions,
  saveResizedImage,
  saveSanitizedSvg,
} from '../../common/storage/image-storage.helpers.js';
import { detectImageMimeType } from '../../common/storage/jxl-decode.helpers.js';
import { deleteFromR2, mirrorToR2 } from '../../common/storage/r2-mirror.helpers.js';
import { AdminGuard } from '../../common/guards/admin.guard.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { ChainsAdminService } from './chains-admin.service.js';

// same repo-root data/ convention as catalog-admin's brand uploads.
const UPLOADS_DIR = join(process.cwd(), '..', '..', 'data', 'uploads', 'chains');
const MAX_DIMENSION_PX = { logo: 512, image: 1600 } as const;
// the small copy saved beside each raster upload (`<name>-thumb.webp`),
// for lists; SVGs scale on their own and get none.
const THUMB_DIMENSION_PX = { logo: 128, image: 320 } as const;

@Controller('admin/chains')
@UseGuards(JwtAuthGuard, AdminGuard)
export class ChainsAdminController {
  constructor(private readonly chainsAdminService: ChainsAdminService) {}

  @Get()
  async list() {
    return this.chainsAdminService.list();
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body(new ZodValidationPipe(updateChainSchema)) body: TUpdateChainInput) {
    return this.chainsAdminService.update(id, body);
  }

  @Post(':id/logo')
  async uploadLogo(@Param('id') id: string, @Req() req: FastifyRequest) {
    return this.uploadAsset(id, req, 'logo', 'logoUrl');
  }

  @Post(':id/image')
  async uploadImage(@Param('id') id: string, @Req() req: FastifyRequest) {
    return this.uploadAsset(id, req, 'image', 'imageUrl');
  }

  // identical shape to CatalogAdminController's own uploadBrandAsset —
  // same filename-includes-kind fix, same SVG-vs-raster branch. Kept
  // duplicated rather than shared: the two controllers point at different
  // UPLOADS_DIR/service, and this is the only place either does so.
  private async uploadAsset(id: string, req: FastifyRequest, kind: 'logo' | 'image', field: 'logoUrl' | 'imageUrl') {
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
    await mirrorToR2('chains', UPLOADS_DIR, stored.files);
    const updated = await this.chainsAdminService.updateAsset(id, field, `/uploads/chains/${stored.filename}`);
    // the old version goes only once nothing points at it any more
    await deleteFromR2('chains', await removeOtherVersions(UPLOADS_DIR, `${id}-${kind}`, stored.files));
    return updated;
  }
}
