import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Query, UseGuards } from '@nestjs/common';

import { adminListQuerySchema, updateAdminUserSchema } from '@smetka/validation';
import type { TAdminListQuery, TUpdateAdminUserInput } from '@smetka/validation';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { AdminGuard } from '../../common/guards/admin.guard.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { UsersAdminService } from './users-admin.service.js';

// Admin > Users (local API only, not in PublicModule)
@Controller('admin/users')
@UseGuards(JwtAuthGuard, AdminGuard)
export class UsersAdminController {
  constructor(private readonly usersAdminService: UsersAdminService) {}

  @Get('page')
  async page(@Query(new ZodValidationPipe(adminListQuerySchema)) query: TAdminListQuery) {
    return this.usersAdminService.page(query);
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateAdminUserSchema)) body: TUpdateAdminUserInput,
    @CurrentUser() user: IAuthenticatedUser,
  ) {
    return this.usersAdminService.update(id, body, user.sub);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: IAuthenticatedUser) {
    await this.usersAdminService.remove(id, user.sub);
  }
}
