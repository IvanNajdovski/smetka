import { Module } from '@nestjs/common';

import { ShopController } from './shop.controller.js';
import { ShopRouteService } from './shop-route.service.js';
import { ShopService } from './shop.service.js';

@Module({
  controllers: [ShopController],
  providers: [ShopService, ShopRouteService],
})
export class ShopModule {}
