import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';

import { createTrafficBlockSchema, trafficRoutesQuerySchema, trafficVisitorsQuerySchema } from '@smetka/validation';
import type { TCreateTrafficBlockInput, TTrafficRoutesQuery, TTrafficVisitorsQuery } from '@smetka/validation';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { AdminGuard } from '../../common/guards/admin.guard.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { TrafficAdminService } from './traffic-admin.service.js';

// Admin > Traffic (local API only, not in PublicModule)
@Controller('admin/traffic')
@UseGuards(JwtAuthGuard, AdminGuard)
export class TrafficAdminController {
  constructor(private readonly trafficAdminService: TrafficAdminService) {}

  @Get('visitors')
  async visitors(@Query(new ZodValidationPipe(trafficVisitorsQuerySchema)) query: TTrafficVisitorsQuery) {
    return this.trafficAdminService.visitors(query);
  }

  @Get('routes')
  async routes(@Query(new ZodValidationPipe(trafficRoutesQuerySchema)) query: TTrafficRoutesQuery) {
    return this.trafficAdminService.routes(query.days);
  }

  @Get('blocks')
  async blocks() {
    return this.trafficAdminService.blocks();
  }

  @Post('blocks')
  async block(@Body(new ZodValidationPipe(createTrafficBlockSchema)) body: TCreateTrafficBlockInput, @CurrentUser() user: IAuthenticatedUser) {
    return this.trafficAdminService.block(body, user.sub);
  }

  @Delete('blocks/:id')
  @HttpCode(204)
  async unblock(@Param('id', ParseUUIDPipe) id: string) {
    await this.trafficAdminService.unblock(id);
  }
}
