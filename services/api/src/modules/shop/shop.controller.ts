import { Body, Controller, Get, HttpCode, HttpException, HttpStatus, Post, Req, UseInterceptors } from '@nestjs/common';
import { z } from 'zod';
import type { FastifyRequest } from 'fastify';

import { shopPlanSchema, shopRouteSchema } from '@smetka/validation';
import type { TShopPlanInput, TShopRouteInput } from '@smetka/validation';

import { LogoToneInterceptor } from '../../common/logo-tone/logo-tone.interceptor.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { ReportRateLimiter, senderOf } from '../site-reports/site-reports.helpers.js';
import { SHOP_PLANS_PER_WINDOW, SHOP_PLANS_SITE_PER_WINDOW, SHOP_PLAN_WINDOW_MS } from './shop.constants.js';
import { ShopRouteService } from './shop-route.service.js';
import { ShopService } from './shop.service.js';

/** The website's shopping list: where to buy it. Public (the list lives in
 *  the visitor's browser); POST keeps the location out of URLs and logs.
 *  A plan runs a few heavy queries, so it's rate limited per sender and
 *  site-wide, in memory. */
@UseInterceptors(LogoToneInterceptor)
@Controller('shop')
export class ShopController {
  private readonly limiter = new ReportRateLimiter(SHOP_PLANS_PER_WINDOW, SHOP_PLANS_SITE_PER_WINDOW, SHOP_PLAN_WINDOW_MS);

  constructor(
    private readonly shopService: ShopService,
    private readonly shopRouteService: ShopRouteService,
  ) {}

  @Post('list-products')
  @HttpCode(200)
  async listProducts(@Body(new ZodValidationPipe(z.array(z.string().uuid()).min(1).max(60))) ids: string[]) {
    return this.shopService.listProducts(ids);
  }

  @Post('plan')
  @HttpCode(200)
  async plan(@Req() req: FastifyRequest, @Body(new ZodValidationPipe(shopPlanSchema)) body: TShopPlanInput) {
    if (!this.limiter.allow(senderOf(req.headers, req.ip))) {
      throw new HttpException('Too many requests', HttpStatus.TOO_MANY_REQUESTS);
    }
    return this.shopService.plan(body);
  }

  /** a car route through a plan's stops in the quickest order, from our own OSRM; empty when it's off */
  @Post('route')
  @HttpCode(200)
  async route(@Body(new ZodValidationPipe(shopRouteSchema)) body: TShopRouteInput) {
    return this.shopRouteService.route(body);
  }

  /** towns with stores to shop at, most stores first */
  @Get('towns')
  async towns() {
    return this.shopService.towns();
  }
}
