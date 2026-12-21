import { readFile, unlink } from 'node:fs/promises';
import { basename, join } from 'node:path';

import { BadRequestException, NotFoundException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards, UseInterceptors } from '@nestjs/common';

import type { FastifyRequest } from 'fastify';
import type { IBrandImageSuggestionDecision, IGoldImageCheckDecision, IImageSuggestionDecision } from '@smetka/shared-types';
import { adminListQuerySchema, type TAdminListQuery } from '@smetka/validation';

import {
  addGoldImageSchema,
  flagGoldImageSchema,
  goldImageSourceUrlSchema,
  assignCategorySchema,
  attachAliasSchema,
  createBrandSchema,
  createManufacturerSchema,
  decideBrandImageSuggestionSchema,
  decideImageCheckSchema,
  decideImageSuggestionSchema,
  mergeBrandsSchema,
  mergeProductsSchema,
  orderGoldImagesSchema,
  resolveBrandSchema,
  setSaleTypeSchema,
  updateBrandSchema,
  addBrandDistributorSchema,
  updateManufacturerSchema,
  missingImagesQuerySchema,
} from '@smetka/validation';
import type {
  TAddGoldImageInput,
  TAssignCategoryInput,
  TAddBrandDistributorInput,
  TAttachAliasInput,
  TCreateBrandInput,
  TCreateManufacturerInput,
  TDecideBrandImageSuggestionInput,
  TDecideImageCheckInput,
  TDecideImageSuggestionInput,
  TFlagGoldImageInput,
  TMergeBrandsInput,
  TMergeProductsInput,
  TOrderGoldImagesInput,
  TResolveBrandInput,
  TSetSaleTypeInput,
  TUpdateBrandInput,
  TUpdateManufacturerInput,
  TMissingImagesQuery,
} from '@smetka/validation';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  ALLOWED_RASTER_MIME_TYPES,
  THUMB_SUFFIX,
  removeOtherVersions,
  saveResizedImage,
  saveSanitizedSvg,
} from '../../common/storage/image-storage.helpers.js';
import { detectImageMimeType } from '../../common/storage/jxl-decode.helpers.js';
import { deleteFromR2, mirrorToR2, uploadedImageUrl } from '../../common/storage/r2-mirror.helpers.js';
import { AdminGuard } from '../../common/guards/admin.guard.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { JwtAuthGuard, type IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { LogoToneInterceptor } from '../../common/logo-tone/logo-tone.interceptor.js';
import { LogoToneService } from '../../common/logo-tone/logo-tone.service.js';
import { logoFileNeedsDarkPlate } from '../../common/storage/logo-tone.helpers.js';
import { CatalogAdminService } from './catalog-admin.service.js';

// same repo-root data/ convention as services/ingest's own archive/
// snapshots/logs dirs (see root .gitignore) — process.cwd() is
// services/api when run via its own start:dev/start script.
const UPLOADS_DIR = join(process.cwd(), '..', '..', 'data', 'uploads', 'brands');
// logos are the clean brand mark (favicon-style, small) — same cap
// preprop's own avatar uploads use; images are broader photography and
// get real room, same cap preprop's property-photo uploads use.
const MAX_DIMENSION_PX = { logo: 512, image: 1600 } as const;
// the small copy saved beside each raster upload (`<name>-thumb.webp`),
// for lists; SVGs scale on their own and get none.
const THUMB_DIMENSION_PX = { logo: 128, image: 320 } as const;
// gold product photos uploaded on /admin: served at /uploads/products/*,
// beside services/ingest's R2 product keys (products/<id>-<hash>.webp)
// manufacturer logos uploaded on /admin: served at /uploads/manufacturers/*,
// R2 folder manufacturers/ (same name)
const MANUFACTURER_UPLOADS_DIR = join(process.cwd(), '..', '..', 'data', 'uploads', 'manufacturers');
const PRODUCT_UPLOADS_DIR = join(process.cwd(), '..', '..', 'data', 'uploads', 'products');
const PRODUCT_MAX_DIMENSION_PX = 1600;
const PRODUCT_THUMB_DIMENSION_PX = 320;
// image search results waiting for a person (gold_image_suggestions,
// brand_image_suggestions): saved here by services/ingest (served at
// /uploads/suggestions/*) and copied to R2 as review/<file> (image_store.py);
// never an image column's value. Accepting moves the file to its real place;
// either decision deletes both copies.
const SUGGESTION_DIR = join(process.cwd(), '..', '..', 'data', 'uploads', 'suggestions');
const REVIEW_R2_FOLDER = 'review';

/** a suggestion's file: the local copy, else the R2 review/ copy */
async function readSuggestionFile(fileName: string): Promise<Buffer> {
  const name = basename(fileName);
  try {
    return await readFile(join(SUGGESTION_DIR, name));
  } catch {
    const base = (process.env.CLOUDFLARE_R2_PUBLIC_BASE_URL ?? '').replace(/\/$/, '');
    const res = base ? await fetch(`${base}/${REVIEW_R2_FOLDER}/${encodeURIComponent(name)}`) : undefined;
    if (!res?.ok) throw new NotFoundException(`Suggestion file ${name} is missing`);
    return Buffer.from(await res.arrayBuffer());
  }
}

/** after a decision: the local file and its R2 review/ copy go */
async function dropSuggestionFile(fileName: string): Promise<void> {
  const name = basename(fileName);
  await unlink(join(SUGGESTION_DIR, name)).catch(() => undefined);
  await deleteFromR2(REVIEW_R2_FOLDER, [name]);
}

// marks logos drawn for a dark plate (logoOnDark) in every response
@UseInterceptors(LogoToneInterceptor)
@Controller('admin/catalog')
@UseGuards(JwtAuthGuard, AdminGuard)
export class CatalogAdminController {
  constructor(
    private readonly catalogAdminService: CatalogAdminService,
    private readonly logoTones: LogoToneService,
  ) {}

  @Get('categories')
  async listCategories() {
    return this.catalogAdminService.listCategories();
  }

  // Catalog page routes — GOLD layer (silver_products/gold_products), not
  // the old products/productAliases tables. See CatalogAdminService's own
  // "GOLD layer" section comment for the full reasoning and what changed.
  @Get('categories/:id/suggestions')
  async categorySuggestions(@Param('id') id: string, @Query('limit') limit?: string) {
    return this.catalogAdminService.goldCategorySuggestions(id, limit ? Number(limit) : undefined);
  }

  @Get('products/:id/similar')
  async similarProducts(@Param('id') id: string, @Query('limit') limit?: string) {
    return this.catalogAdminService.similarGoldProducts(id, limit ? Number(limit) : undefined);
  }

  @Get('products')
  async listProducts(
    @Query('categoryId') categoryId?: string,
    @Query('subcategoryIds') subcategoryIds?: string,
    @Query('search') search?: string,
    @Query('sizeValue') sizeValue?: string,
    @Query('sizeUnit') sizeUnit?: string,
    @Query('minChains') minChains?: string,
    @Query('maxChains') maxChains?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.catalogAdminService.listGoldProducts({
      minChains: minChains ? Number(minChains) : undefined,
      maxChains: maxChains ? Number(maxChains) : undefined,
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
    return this.catalogAdminService.searchUnmatchedSilver({ chainId, search, limit: limit ? Number(limit) : undefined });
  }

  // route params stay named productId/aliasId for URL/frontend compat —
  // they now address a gold_products id and a silver_products_gold_product
  // member id respectively.
  @Delete('products/:productId/aliases/:aliasId')
  async removeAlias(@Param('productId') productId: string, @Param('aliasId') aliasId: string) {
    return this.catalogAdminService.removeGoldMember(productId, aliasId);
  }

  @Post('products/:productId/aliases')
  async attachAlias(
    @Param('productId') productId: string,
    @Body(new ZodValidationPipe(attachAliasSchema)) body: TAttachAliasInput,
  ) {
    return this.catalogAdminService.attachGoldMember(productId, body);
  }

  // no merge-candidates-style audit trail for gold merges — see
  // CatalogAdminService.mergeGoldProducts' own docstring for why.
  @Post('products/merge')
  async mergeProducts(@Body(new ZodValidationPipe(mergeProductsSchema)) body: TMergeProductsInput) {
    await this.catalogAdminService.mergeGoldProducts(body.keeperProductId, body.memberProductIds);
    return { keeperProductId: body.keeperProductId };
  }

  @Patch('products/:id/category')
  async assignCategory(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(assignCategorySchema)) body: TAssignCategoryInput,
  ) {
    return this.catalogAdminService.assignGoldCategory(id, body.categoryId);
  }

  // several images per gold product (gold_product_images); the first is
  // gold_products.image_url. Every route returns the hydrated product.
  @Post('products/:id/images')
  async uploadGoldImage(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: FastifyRequest,
    @CurrentUser() user: IAuthenticatedUser,
  ) {
    const { url, sourceUrl, shows } = await this.storeUploadedProductImage(id, req);
    // a label typed by the person uploading counts as reviewed
    return this.catalogAdminService.addGoldImage(id, { url, source: 'upload', sourceUrl, shows, showsReviewed: true }, user.sub);
  }

  // To review > Copyright: a new file takes the staged image's place
  // (same position) and the old one is deleted
  @Post('products/:id/images/:imageId/replace')
  async replaceGoldImage(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
    @Req() req: FastifyRequest,
    @CurrentUser() user: IAuthenticatedUser,
  ) {
    const { url, sourceUrl } = await this.storeUploadedProductImage(id, req);
    const { product, url: oldUrl } = await this.catalogAdminService.replaceGoldImage(
      id,
      imageId,
      { url, source: 'upload', sourceUrl },
      user.sub,
    );
    await this.deleteUploadedFile(oldUrl);
    return product;
  }

  // stage an image for replacing, or clear it (optionally recording its source)
  @Patch('products/:id/images/:imageId/flag')
  async flagGoldImage(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
    @Body(new ZodValidationPipe(flagGoldImageSchema)) body: TFlagGoldImageInput,
  ) {
    return this.catalogAdminService.flagGoldImage(id, imageId, body.replaceReason, body.sourceUrl);
  }

  @Get('image-flags')
  async listCopyrightImages(@Query('limit') limit?: string, @Query('offset') offset?: string) {
    return this.catalogAdminService.listCopyrightImages(
      Math.min(Math.max(Number(limit) || 20, 1), 100),
      Math.max(Number(offset) || 0, 0),
    );
  }

  /** Reads a multipart product photo (optional `sourceUrl` and `shows`
   *  fields sent before the file), stores it as webp + thumb and copies it to R2. */
  private async storeUploadedProductImage(goldProductId: string, req: FastifyRequest) {
    const file = await req.file();
    if (!file) {
      throw new BadRequestException('No file uploaded');
    }
    const sourceField = file.fields.sourceUrl;
    const rawSource = sourceField && !Array.isArray(sourceField) && sourceField.type === 'field' ? String(sourceField.value) : '';
    const parsedSource = rawSource ? goldImageSourceUrlSchema.safeParse(rawSource) : undefined;
    if (parsedSource && !parsedSource.success) {
      throw new BadRequestException(`Invalid source link: ${parsedSource.error.issues[0]?.message ?? 'not a URL'}`);
    }
    const showsField = file.fields.shows;
    const shows =
      showsField && !Array.isArray(showsField) && showsField.type === 'field' ? String(showsField.value).trim().slice(0, 300) : '';
    // raster only: a product photo is never a vector
    const buffer = await file.toBuffer();
    const mimetype = detectImageMimeType(buffer, file.mimetype);
    if (!ALLOWED_RASTER_MIME_TYPES.has(mimetype)) {
      throw new BadRequestException(`Unsupported image type: ${mimetype}`);
    }
    const stored = await saveResizedImage(
      buffer,
      PRODUCT_UPLOADS_DIR,
      goldProductId,
      PRODUCT_MAX_DIMENSION_PX,
      PRODUCT_THUMB_DIMENSION_PX,
    );
    const onR2 = await mirrorToR2('products', PRODUCT_UPLOADS_DIR, stored.files);
    return { url: uploadedImageUrl('products', stored.filename, onR2), sourceUrl: parsedSource?.data, shows: shows || undefined };
  }

  /** An uploaded file goes with its last row (a URL added from elsewhere is
   *  only forgotten). Reused photos share a URL, so a file another product
   *  still shows stays. */
  private async deleteUploadedFile(url: string): Promise<void> {
    if (await this.catalogAdminService.isImageUrlInUse(url)) return;
    const r2Base = (process.env.CLOUDFLARE_R2_PUBLIC_BASE_URL ?? '').replace(/\/$/, '');
    const local = url.startsWith('/uploads/products/');
    const onR2 = r2Base !== '' && url.startsWith(`${r2Base}/products/`);
    if (!local && !onR2) return;
    const name = basename(url);
    const files = [name, name.replace(/\.webp$/, `${THUMB_SUFFIX}.webp`)];
    for (const f of files) {
      await unlink(join(PRODUCT_UPLOADS_DIR, f)).catch(() => undefined);
    }
    await deleteFromR2('products', files);
  }

  @Post('products/:id/images/url')
  async addGoldImageUrl(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(addGoldImageSchema)) body: TAddGoldImageInput,
    @CurrentUser() user: IAuthenticatedUser,
  ) {
    return this.catalogAdminService.addGoldImage(
      id,
      { url: body.url, source: 'url', sourceUrl: body.sourceUrl, primary: body.primary },
      user.sub,
    );
  }

  // To review > Images: suggested images kept locally until a person
  // decides. Accepting stores the file as a product image exactly like an
  // upload (webp + thumb, R2 copy); either way the local copy is deleted.
  @Get('image-suggestions')
  async listImageSuggestions(@Query('limit') limit?: string, @Query('offset') offset?: string) {
    return this.catalogAdminService.listImageSuggestions(
      limit ? Number(limit) : undefined,
      offset ? Number(offset) : undefined,
    );
  }

  // To review > Broken photo: images on a local path the public site can't show
  @Get('image-suggestions/broken')
  async listBrokenImages(@Query('limit') limit?: string, @Query('offset') offset?: string) {
    return this.catalogAdminService.listBrokenImages(Math.min(Number(limit) || 20, 100), Math.max(Number(offset) || 0, 0));
  }

  // To review > No photo: loose goods with no image, for the admin to upload
  @Get('image-suggestions/missing')
  async listMissingImages(@Query(new ZodValidationPipe(missingImagesQuerySchema)) query: TMissingImagesQuery) {
    return this.catalogAdminService.listMissingImages(query);
  }

  // To review > Brand images: logos and brand images waiting for a person
  @Get('brand-image-suggestions')
  async listBrandImageSuggestions(@Query('limit') limit?: string, @Query('offset') offset?: string) {
    return this.catalogAdminService.listBrandImageSuggestions(
      limit ? Number(limit) : undefined,
      offset ? Number(offset) : undefined,
    );
  }

  // accepting replaces the brand's current logo (or image) with the file
  @Post('brand-image-suggestions/:id')
  async decideBrandImageSuggestion(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(decideBrandImageSuggestionSchema)) body: TDecideBrandImageSuggestionInput,
    @CurrentUser() user: IAuthenticatedUser,
  ): Promise<IBrandImageSuggestionDecision> {
    const suggestion = await this.catalogAdminService.getPendingBrandImageSuggestion(id);
    const kind = suggestion.kind === 'image' ? 'image' : 'logo';
    if (body.accept) {
      await this.storeBrandAsset(suggestion.brandId, await readSuggestionFile(suggestion.fileName), '', kind, kind === 'logo' ? 'logoUrl' : 'imageUrl');
    }
    const status = body.accept ? 'accepted' : 'rejected';
    await this.catalogAdminService.markBrandImageSuggestion(id, status, user.sub);
    await dropSuggestionFile(suggestion.fileName);
    return { id, status, ...(await this.catalogAdminService.brandAssets(suggestion.brandId)) };
  }

  @Post('image-suggestions/:id')
  async decideImageSuggestion(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(decideImageSuggestionSchema)) body: TDecideImageSuggestionInput,
    @CurrentUser() user: IAuthenticatedUser,
  ) {
    const suggestion = await this.catalogAdminService.getPendingImageSuggestion(id);
    if (body.accept) {
      const buffer = await readSuggestionFile(suggestion.fileName);
      const mimetype = detectImageMimeType(buffer, '');
      if (!ALLOWED_RASTER_MIME_TYPES.has(mimetype)) {
        throw new BadRequestException(`Unsupported image type: ${mimetype}`);
      }
      const stored = await saveResizedImage(
        buffer,
        PRODUCT_UPLOADS_DIR,
        suggestion.goldProductId,
        PRODUCT_MAX_DIMENSION_PX,
        PRODUCT_THUMB_DIMENSION_PX,
      );
      const onR2 = await mirrorToR2('products', PRODUCT_UPLOADS_DIR, stored.files);
      await this.catalogAdminService.addGoldImage(
        suggestion.goldProductId,
        {
          url: uploadedImageUrl('products', stored.filename, onR2),
          source: 'search',
          sourceUrl: suggestion.sourceUrl,
          primary: body.primary,
          foundForSilverProductId: suggestion.foundForSilverProductId,
          // the found page's title: unreviewed until the next photo review
          shows: suggestion.shows,
        },
        user.sub,
      );
    }
    const status = body.accept ? 'accepted' : 'rejected';
    await this.catalogAdminService.markImageSuggestion(id, status, user.sub);
    await dropSuggestionFile(suggestion.fileName);
    const decision: IImageSuggestionDecision = {
      id,
      status,
      images: await this.catalogAdminService.goldImages(suggestion.goldProductId),
    };
    return decision;
  }

  // To review > Photo checks: photos that may belong to a listing that left
  // their product (queued by a trigger on every split, unlink and move)
  @Get('image-checks')
  async listImageChecks(@Query('limit') limit?: string, @Query('offset') offset?: string) {
    return this.catalogAdminService.listImageChecks(
      Math.min(Math.max(Number(limit) || 20, 1), 100),
      Math.max(Number(offset) || 0, 0),
    );
  }

  @Post('image-checks/:id')
  async decideImageCheck(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(decideImageCheckSchema)) body: TDecideImageCheckInput,
    @CurrentUser() user: IAuthenticatedUser,
  ): Promise<IGoldImageCheckDecision> {
    const { status, removedUrl } = await this.catalogAdminService.decideImageCheck(id, body.action, user.sub);
    if (removedUrl) await this.deleteUploadedFile(removedUrl);
    return { id, status };
  }

  @Patch('products/:id/images/order')
  async orderGoldImages(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(orderGoldImagesSchema)) body: TOrderGoldImagesInput,
  ) {
    return this.catalogAdminService.orderGoldImages(id, body.imageIds);
  }

  @Delete('products/:id/images/:imageId')
  async deleteGoldImage(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
  ) {
    const { product, url } = await this.catalogAdminService.deleteGoldImage(id, imageId);
    await this.deleteUploadedFile(url);
    return product;
  }

  // the resolution queue (brandStatus/saleType undetermined rows) — see
  // CatalogAdminService.listUnresolvedProducts' own docstring for why
  // `kind` picks one axis at a time rather than listing both together.
  @Get('products/unresolved')
  async listUnresolvedProducts(
    @Query('kind') kind: 'brand' | 'saleType' = 'brand',
    @Query('categoryId') categoryId?: string,
    @Query('chainId') chainId?: string,
    @Query('search') search?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.catalogAdminService.listUnresolvedProducts({
      kind,
      categoryId,
      chainId,
      search,
      limit: limit ? Number(limit) : undefined,
      offset: offset ? Number(offset) : undefined,
    });
  }

  @Post('products/:id/resolve-brand')
  async resolveBrand(
    @CurrentUser() user: IAuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(resolveBrandSchema)) body: TResolveBrandInput,
  ) {
    return this.catalogAdminService.resolveBrand(id, body, user.sub);
  }

  @Patch('products/:id/sale-type')
  async setSaleType(
    @CurrentUser() user: IAuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(setSaleTypeSchema)) body: TSetSaleTypeInput,
  ) {
    return this.catalogAdminService.setSaleType(id, body.saleType, user.sub);
  }

  @Get('brands')
  async listBrands(
    @Query('search') search?: string,
    @Query('checkRelatedProducts') checkRelatedProducts?: string,
    @Query('missingWebsite') missingWebsite?: string,
    @Query('missingLogo') missingLogo?: string,
    @Query('missingImage') missingImage?: string,
    @Query('logoPending') logoPending?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.catalogAdminService.listBrands({
      search,
      checkRelatedProducts: checkRelatedProducts === 'true' ? true : undefined,
      missingWebsite: missingWebsite === 'true' ? true : undefined,
      missingLogo: missingLogo === 'true' ? true : undefined,
      missingImage: missingImage === 'true' ? true : undefined,
      logoPending: logoPending === 'true' ? true : undefined,
      limit: limit ? Number(limit) : undefined,
      offset: offset ? Number(offset) : undefined,
    });
  }

  @Get('brands/page')
  async pageBrands(@Query(new ZodValidationPipe(adminListQuerySchema)) query: TAdminListQuery) {
    return this.catalogAdminService.pageBrands(query);
  }

  @Get('manufacturers/page')
  async pageManufacturers(@Query(new ZodValidationPipe(adminListQuerySchema)) query: TAdminListQuery) {
    return this.catalogAdminService.pageManufacturers(query);
  }

  @Get('brands/count')
  async countBrands(
    @Query('search') search?: string,
    @Query('checkRelatedProducts') checkRelatedProducts?: string,
    @Query('missingWebsite') missingWebsite?: string,
    @Query('missingLogo') missingLogo?: string,
    @Query('missingImage') missingImage?: string,
    @Query('logoPending') logoPending?: string,
  ) {
    const count = await this.catalogAdminService.countBrands({
      search,
      checkRelatedProducts: checkRelatedProducts === 'true' ? true : undefined,
      missingWebsite: missingWebsite === 'true' ? true : undefined,
      missingLogo: missingLogo === 'true' ? true : undefined,
      missingImage: missingImage === 'true' ? true : undefined,
      logoPending: logoPending === 'true' ? true : undefined,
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

  /** who distributes the brand in a country (brand_distributors) */
  @Post('brands/:id/distributors')
  async addBrandDistributor(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(addBrandDistributorSchema)) body: TAddBrandDistributorInput,
  ) {
    return this.catalogAdminService.addBrandDistributor(id, body);
  }

  @Delete('brands/:id/distributors/:distributorId')
  async removeBrandDistributor(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('distributorId', new ParseUUIDPipe()) distributorId: string,
  ) {
    return this.catalogAdminService.removeBrandDistributor(id, distributorId);
  }

  @Get('brands/:id/products')
  async brandProducts(@Param('id') id: string, @Query('limit') limit?: string, @Query('offset') offset?: string) {
    return this.catalogAdminService.getBrandProducts(
      id,
      Math.min(Math.max(Number(limit) || 20, 1), 100),
      Math.max(Number(offset) || 0, 0),
    );
  }

  @Post('brands/merge')
  async mergeBrands(
    @CurrentUser() user: IAuthenticatedUser,
    @Body(new ZodValidationPipe(mergeBrandsSchema)) body: TMergeBrandsInput,
  ) {
    return this.catalogAdminService.mergeBrands(body.keeperBrandId, body.memberBrandIds, user.sub);
  }

  @Get('manufacturers')
  async listManufacturers(
    @Query('search') search?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.catalogAdminService.listManufacturers({
      search: search || undefined,
      limit: limit ? Number(limit) : undefined,
      offset: offset ? Number(offset) : undefined,
    });
  }

  @Post('manufacturers')
  async createManufacturer(@Body(new ZodValidationPipe(createManufacturerSchema)) body: TCreateManufacturerInput) {
    return this.catalogAdminService.createManufacturer(body);
  }

  @Patch('manufacturers/:id')
  async updateManufacturer(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateManufacturerSchema)) body: TUpdateManufacturerInput,
  ) {
    return this.catalogAdminService.updateManufacturer(id, body);
  }

  // a maker's logo, stored like a brand logo: webp + thumb (or a sanitized
  // SVG) as `<id>-logo-<hash>`, copied to R2, older versions removed
  @Post('manufacturers/:id/logo')
  async uploadManufacturerLogo(@Param('id', ParseUUIDPipe) id: string, @Req() req: FastifyRequest) {
    const file = await req.file();
    if (!file) {
      throw new BadRequestException('No file uploaded');
    }
    const buffer = await file.toBuffer();
    const mimetype = detectImageMimeType(buffer, file.mimetype);
    if (!ALLOWED_IMAGE_MIME_TYPES.has(mimetype)) {
      throw new BadRequestException(`Unsupported image type: ${mimetype}`);
    }
    const base = `${id}-logo`;
    const stored =
      mimetype === 'image/svg+xml'
        ? await saveSanitizedSvg(buffer, MANUFACTURER_UPLOADS_DIR, base)
        : await saveResizedImage(buffer, MANUFACTURER_UPLOADS_DIR, base, MAX_DIMENSION_PX.logo, THUMB_DIMENSION_PX.logo);
    const onR2 = await mirrorToR2('manufacturers', MANUFACTURER_UPLOADS_DIR, stored.files);
    const logoOnDark = await logoFileNeedsDarkPlate(join(MANUFACTURER_UPLOADS_DIR, stored.filename));
    const updated = await this.catalogAdminService.updateManufacturerLogo(
      id,
      uploadedImageUrl('manufacturers', stored.filename, onR2),
      logoOnDark,
    );
    this.logoTones.invalidate();
    await deleteFromR2('manufacturers', await removeOtherVersions(MANUFACTURER_UPLOADS_DIR, base, stored.files));
    return updated;
  }

  @Get('manufacturers/:id/brands')
  async manufacturerBrands(@Param('id') id: string, @Query('limit') limit?: string, @Query('offset') offset?: string) {
    return this.catalogAdminService.getManufacturerBrands(
      id,
      Math.min(Math.max(Number(limit) || 20, 1), 100),
      Math.max(Number(offset) || 0, 0),
    );
  }

  @Post('brands')
  async createBrand(@Body(new ZodValidationPipe(createBrandSchema)) body: TCreateBrandInput) {
    return this.catalogAdminService.createBrand(body);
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
    return this.storeBrandAsset(id, await file.toBuffer(), file.mimetype, kind, field);
  }

  // stores a brand logo/image the way an upload does: an admin upload, or an
  // accepted To review > Brand images suggestion
  private async storeBrandAsset(
    id: string,
    buffer: Buffer,
    declaredMimetype: string,
    kind: 'logo' | 'image',
    field: 'logoUrl' | 'imageUrl',
  ) {
    const mimetype = detectImageMimeType(buffer, declaredMimetype);
    if (!ALLOWED_IMAGE_MIME_TYPES.has(mimetype)) {
      throw new BadRequestException(`Unsupported image type: ${mimetype}`);
    }
    // SVG skips the raster pipeline entirely (sharp can't meaningfully
    // "resize" a vector — see image-storage.helpers.ts) and instead goes
    // through sanitize-html to strip scripting/external-reference risk
    // before being stored as-is; every other format is always re-encoded
    // to webp (ported from preprop) regardless of its original
    // format/extension — a high-res upload is auto-shrunk to a sane cap
    // rather than stored as-is.
    const stored =
      mimetype === 'image/svg+xml'
        ? await saveSanitizedSvg(buffer, UPLOADS_DIR, `${id}-${kind}`)
        : await saveResizedImage(buffer, UPLOADS_DIR, `${id}-${kind}`, MAX_DIMENSION_PX[kind], THUMB_DIMENSION_PX[kind]);
    // the public R2 URL once copied there, else the relative `/uploads/`
    // path that apps/web prefixes with NEXT_PUBLIC_API_URL
    const onR2 = await mirrorToR2('brands', UPLOADS_DIR, stored.files);
    // a logo in light ink on transparency gets a dark plate on the site
    const logoOnDark = kind === 'logo' ? await logoFileNeedsDarkPlate(join(UPLOADS_DIR, stored.filename)) : undefined;
    const updated = await this.catalogAdminService.updateBrandAsset(id, field, uploadedImageUrl('brands', stored.filename, onR2), logoOnDark);
    this.logoTones.invalidate();
    // the old version goes only once nothing points at it any more
    await deleteFromR2('brands', await removeOtherVersions(UPLOADS_DIR, `${id}-${kind}`, stored.files));
    return updated;
  }
}
