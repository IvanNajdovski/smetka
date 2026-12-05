import { Module } from '@nestjs/common';

import { SharedShoppingListsController, ShoppingListsController } from './shopping-lists.controller.js';
import { ShoppingListsService } from './shopping-lists.service.js';

@Module({
  controllers: [SharedShoppingListsController, ShoppingListsController],
  providers: [ShoppingListsService],
})
export class ShoppingListsModule {}
