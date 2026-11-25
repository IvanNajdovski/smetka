import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query, UseGuards } from '@nestjs/common';

import { adminSilverListQuerySchema, updateAdminSilverSchema } from '@smetka/validation';
import type { TAdminSilverListQuery, TUpdateAdminSilverInput } from '@smetka/validation';

import { AdminGuard } from '../../common/guards/admin.guard.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { JwtAuthGuard, type IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { SilverAdminService } from './silver-admin.service.js';

/** the admin's Silver page: every chain listing, searchable and editable */
@Controller('admin/silver')
@UseGuards(JwtAuthGuard, AdminGuard)
export class SilverAdminController {
  constructor(private readonly silver: SilverAdminService) {}

  @Get()
  list(@Query(new ZodValidationPipe(adminSilverListQuerySchema)) query: TAdminSilverListQuery) {
    return this.silver.list(query);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.silver.get(id);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateAdminSilverSchema)) body: TUpdateAdminSilverInput,
    @CurrentUser() user: IAuthenticatedUser,
  ) {
    return this.silver.update(id, body, user.sub);
  }
}
