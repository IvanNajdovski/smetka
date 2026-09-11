import { Body, Controller, Post, UseGuards, UsePipes } from '@nestjs/common';

import { uploadReceiptSchema } from '@smetka/validation';
import type { TUploadReceiptInput } from '@smetka/validation';

import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { ReceiptsService } from './receipts.service.js';

@Controller('receipts')
@UseGuards(JwtAuthGuard)
export class ReceiptsController {
  constructor(private readonly receiptsService: ReceiptsService) {}

  @Post()
  @UsePipes(new ZodValidationPipe(uploadReceiptSchema))
  async upload(@CurrentUser() user: IAuthenticatedUser, @Body() body: TUploadReceiptInput) {
    return this.receiptsService.upload(user.sub, body);
  }
}
