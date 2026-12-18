import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';

import { organizeListsSchema, type TOrganizeListsInput, createShoppingListSchema, updateShoppingListSchema } from '@smetka/validation';
import type { TCreateShoppingListInput, TUpdateShoppingListInput } from '@smetka/validation';

import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { ShoppingListsService } from './shopping-lists.service.js';

/** A list opened from its read-only share link: no account. Declared
 *  apart from the signed-in routes so their guard doesn't cover it. */
@Controller('shopping-lists/shared')
export class SharedShoppingListsController {
  constructor(private readonly shoppingListsService: ShoppingListsService) {}

  @Get(':token')
  async shared(@Param('token') token: string) {
    return this.shoppingListsService.shared(token);
  }
}

/** A signed-in user's saved shopping lists (the website's /list and /lists). */
@Controller('shopping-lists')
@UseGuards(JwtAuthGuard)
export class ShoppingListsController {
  constructor(private readonly shoppingListsService: ShoppingListsService) {}

  @Get()
  async list(@CurrentUser() user: IAuthenticatedUser) {
    return this.shoppingListsService.list(user.sub);
  }

  @Post()
  async create(
    @CurrentUser() user: IAuthenticatedUser,
    @Body(new ZodValidationPipe(createShoppingListSchema)) body: TCreateShoppingListInput,
  ) {
    return this.shoppingListsService.create(user.sub, body);
  }

  @Post('organize')
  organize(@CurrentUser() user: IAuthenticatedUser, @Body(new ZodValidationPipe(organizeListsSchema)) body: TOrganizeListsInput) {
    return this.shoppingListsService.organize(user.sub, body);
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: IAuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateShoppingListSchema)) body: TUpdateShoppingListInput,
  ) {
    return this.shoppingListsService.update(user.sub, id, body);
  }

  /** the read-only share link on (POST) or off (DELETE) */
  @Post(':id/share')
  async share(@CurrentUser() user: IAuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.shoppingListsService.setShared(user.sub, id, true);
  }

  @Delete(':id/share')
  async unshare(@CurrentUser() user: IAuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.shoppingListsService.setShared(user.sub, id, false);
  }

  @Delete(':id')
  async remove(@CurrentUser() user: IAuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.shoppingListsService.remove(user.sub, id);
  }
}
