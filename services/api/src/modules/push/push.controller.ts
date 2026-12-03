import { Body, Controller, Delete, HttpCode, Post, UseGuards } from '@nestjs/common';

import { pushTokenSchema } from '@smetka/validation';
import type { TPushTokenInput } from '@smetka/validation';

import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { PushService } from './push.service.js';

/** The app's push token (docs/tasks/mobile-app.md, step 6). The daily sender runs in the worker. */
@Controller('push')
@UseGuards(JwtAuthGuard)
export class PushController {
  constructor(private readonly pushService: PushService) {}

  @Post('token')
  @HttpCode(204)
  async setToken(
    @CurrentUser() user: IAuthenticatedUser,
    @Body(new ZodValidationPipe(pushTokenSchema)) body: TPushTokenInput,
  ) {
    await this.pushService.setToken(user.sub, body);
  }

  @Delete('token')
  @HttpCode(204)
  async clearToken(@CurrentUser() user: IAuthenticatedUser) {
    await this.pushService.clearToken(user.sub);
  }
}
