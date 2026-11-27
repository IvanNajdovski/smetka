import { Body, Controller, HttpCode, HttpException, HttpStatus, Post, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

import {
  createBrandReportSchema,
  createChainRequestSchema,
  createProductReportSchema,
  type TCreateBrandReportInput,
  type TCreateChainRequestInput,
  type TCreateProductReportInput,
} from '@smetka/validation';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { ReportRateLimiter, senderOf } from './site-reports.helpers.js';
import { SiteReportsService } from './site-reports.service.js';

/** "Report a problem" and "Store missing? Request it" from the public site:
 *  no account, rate limited per sender and site-wide. Nothing about the
 *  sender is stored, except the contact an owner leaves on a chain request. */
@Controller('reports')
export class SiteReportsController {
  private readonly limiter = new ReportRateLimiter();

  constructor(private readonly siteReportsService: SiteReportsService) {}

  @Post('products')
  @HttpCode(HttpStatus.CREATED)
  async reportProduct(
    @Req() req: FastifyRequest,
    @Body(new ZodValidationPipe(createProductReportSchema)) body: TCreateProductReportInput,
  ) {
    this.checkRate(req);
    return this.siteReportsService.reportProduct(body);
  }

  @Post('brands')
  @HttpCode(HttpStatus.CREATED)
  async reportBrand(
    @Req() req: FastifyRequest,
    @Body(new ZodValidationPipe(createBrandReportSchema)) body: TCreateBrandReportInput,
  ) {
    this.checkRate(req);
    return this.siteReportsService.reportBrand(body);
  }

  @Post('chains')
  @HttpCode(HttpStatus.CREATED)
  async requestChain(
    @Req() req: FastifyRequest,
    @Body(new ZodValidationPipe(createChainRequestSchema)) body: TCreateChainRequestInput,
  ) {
    this.checkRate(req);
    return this.siteReportsService.requestChain(body);
  }

  private checkRate(req: FastifyRequest): void {
    if (!this.limiter.allow(senderOf(req.headers, req.ip))) {
      throw new HttpException('too many reports, try again later', HttpStatus.TOO_MANY_REQUESTS);
    }
  }
}
