import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';

import { lineSuggestionsQuerySchema, listReceiptsQuerySchema,
  costOverTimeQuerySchema, matchReceiptLineSchema, saveReceiptSchema, spendingBreakdownQuerySchema, spendingItemsQuerySchema, uploadReceiptSchema } from '@smetka/validation';
import type {
  TLineSuggestionsQuery,
  TListReceiptsQuery,
  TCostOverTimeQuery,
  TSpendingBreakdownQuery,
  TSpendingItemsQuery,
  TMatchReceiptLineInput,
  TSaveReceipt,
  TUploadReceipt,
} from '@smetka/validation';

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
    @Body(new ZodValidationPipe(uploadReceiptSchema)) body: TUploadReceipt,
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

  // declared before ':id' (like "spending"): all receipts' products, or one's, week by week
  @Get('cost-over-time')
  async costOverTime(
    @CurrentUser() user: IAuthenticatedUser,
    @Query(new ZodValidationPipe(costOverTimeQuerySchema)) query: TCostOverTimeQuery,
  ) {
    return this.receiptsService.costOverTime(user.sub, query);
  }

  // declared before ':id': the user's products at each chain now against months ago
  @Get('inflation-by-chain')
  async inflationByChain(@CurrentUser() user: IAuthenticatedUser) {
    return this.receiptsService.inflationByChain(user.sub);
  }

  // declared before ':id' so "spending" isn't read as a receipt id
  @Get('spending')
  async spending(@CurrentUser() user: IAuthenticatedUser) {
    return this.receiptsService.spending(user.sub);
  }

  @Get('spending/breakdown')
  async spendingBreakdown(
    @CurrentUser() user: IAuthenticatedUser,
    @Query(new ZodValidationPipe(spendingBreakdownQuerySchema)) query: TSpendingBreakdownQuery,
  ) {
    return this.receiptsService.spendingBreakdown(user.sub, query);
  }

  @Get('spending/items')
  async spendingItems(
    @CurrentUser() user: IAuthenticatedUser,
    @Query(new ZodValidationPipe(spendingItemsQuerySchema)) query: TSpendingItemsQuery,
  ) {
    return this.receiptsService.spendingItems(user.sub, query);
  }

  @Get(':id')
  async get(@CurrentUser() user: IAuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.receiptsService.get(user.sub, id);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() user: IAuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.receiptsService.remove(user.sub, id);
  }

  /** leaving a scan without Save; never deletes a saved receipt */
  @Delete(':id/draft')
  @HttpCode(204)
  async discardDraft(@CurrentUser() user: IAuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.receiptsService.discardDraft(user.sub, id);
  }

  @Get(':id/lines/:lineId/suggestions')
  async lineSuggestions(
    @CurrentUser() user: IAuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('lineId', ParseUUIDPipe) lineId: string,
    @Query(new ZodValidationPipe(lineSuggestionsQuerySchema)) query: TLineSuggestionsQuery,
  ) {
    return this.receiptsService.lineSuggestions(user.sub, id, lineId, query.q);
  }

  @Post(':id/save')
  async save(
    @CurrentUser() user: IAuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(saveReceiptSchema)) body: TSaveReceipt,
  ) {
    return this.receiptsService.save(user.sub, id, body.notFollowed);
  }

  @Post(':id/lines/:lineId/resolve')
  async resolveLine(
    @CurrentUser() user: IAuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('lineId', ParseUUIDPipe) lineId: string,
  ) {
    return this.receiptsService.resolveLine(user.sub, id, lineId);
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
