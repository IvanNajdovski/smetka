import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';

import { listReceiptsQuerySchema, matchReceiptLineSchema, uploadReceiptSchema } from '@smetka/validation';
import type { TListReceiptsQuery, TMatchReceiptLineInput, TUploadReceiptInput } from '@smetka/validation';

import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { ReceiptsService } from './receipts.service.js';

@Controller('receipts')
@UseGuards(JwtAuthGuard)
export class ReceiptsController {
  constructor(private readonly receiptsService: ReceiptsService) {}

  // pipe on @Body, not a method-level @UsePipes: a method-level pipe also
  // runs on the @CurrentUser() param and rejects every upload with 400
  // (found live 2026-10-01 — see services/api/CLAUDE.md's Receipts section)
  @Post()
  async upload(
    @CurrentUser() user: IAuthenticatedUser,
    @Body(new ZodValidationPipe(uploadReceiptSchema)) body: TUploadReceiptInput,
  ) {
    return this.receiptsService.upload(user.sub, body);
  }

  @Get()
  async list(
    @CurrentUser() user: IAuthenticatedUser,
    @Query(new ZodValidationPipe(listReceiptsQuerySchema)) query: TListReceiptsQuery,
  ) {
    return this.receiptsService.list(user.sub, query);
  }

  // declared before ':id' so "spending" isn't read as a receipt id
  @Get('spending')
  async spending(@CurrentUser() user: IAuthenticatedUser) {
    return this.receiptsService.spending(user.sub);
  }

  @Get(':id')
  async get(@CurrentUser() user: IAuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.receiptsService.get(user.sub, id);
  }

  @Get(':id/lines/:lineId/suggestions')
  async lineSuggestions(
    @CurrentUser() user: IAuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('lineId', ParseUUIDPipe) lineId: string,
  ) {
    return this.receiptsService.lineSuggestions(user.sub, id, lineId);
  }

  @Post(':id/lines/:lineId/match')
  async matchLine(
    @CurrentUser() user: IAuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('lineId', ParseUUIDPipe) lineId: string,
    @Body(new ZodValidationPipe(matchReceiptLineSchema)) body: TMatchReceiptLineInput,
  ) {
    return this.receiptsService.matchLine(user.sub, id, lineId, body);
  }
}
