import { Body, Controller, Delete, HttpCode, Post, UseGuards } from '@nestjs/common';

import type { IPushRegistered } from '@smetka/shared-types';
import { pushTokenSchema, removePushTokenSchema, renewPushTokenSchema, withdrawPushSchema } from '@smetka/validation';
import type { TPushTokenInput, TRemovePushTokenInput, TRenewPushTokenInput, TWithdrawPushInput } from '@smetka/validation';

import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { PushService } from './push.service.js';

/** The app's push token (docs/tasks/mobile-app.md, step 6). The daily sender runs in the worker. */
@Controller('push')
export class PushController {
  constructor(private readonly pushService: PushService) {}

  @Post('token')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  async setToken(
    @CurrentUser() user: IAuthenticatedUser,
    @Body(new ZodValidationPipe(pushTokenSchema)) body: TPushTokenInput,
  ): Promise<IPushRegistered> {
    return { registered: await this.pushService.setToken(user.sub, body) };
  }

  /** at launch: an old "on" kept on the phone can't undo an Off */
  @Post('token/renew')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  async renewToken(
    @CurrentUser() user: IAuthenticatedUser,
    @Body(new ZodValidationPipe(renewPushTokenSchema)) body: TRenewPushTokenInput,
  ): Promise<IPushRegistered> {
    return { registered: await this.pushService.renewToken(user.sub, body) };
  }

  @Post('token/withdraw')
  @HttpCode(204)
  @UseGuards(JwtAuthGuard)
  async withdraw(
    @CurrentUser() user: IAuthenticatedUser,
    @Body(new ZodValidationPipe(withdrawPushSchema)) body: TWithdrawPushInput,
  ) {
    await this.pushService.withdraw(user.sub, body.attemptId);
  }

  /** no guard: a phone signed out (or offline when it was) still gets its
   *  registration removed; it proves itself with the token */
  @Post('token/remove')
  @HttpCode(204)
  async removeToken(@Body(new ZodValidationPipe(removePushTokenSchema)) body: TRemovePushTokenInput) {
    await this.pushService.removeToken(body);
  }

  /** app builds from before token/remove */
  @Delete('token')
  @UseGuards(JwtAuthGuard)
  @HttpCode(204)
  async clearToken(@CurrentUser() user: IAuthenticatedUser) {
    await this.pushService.clearToken(user.sub);
  }
}
