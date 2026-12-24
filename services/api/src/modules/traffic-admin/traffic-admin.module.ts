import { Module } from '@nestjs/common';

import { TrafficAdminController } from './traffic-admin.controller.js';
import { TrafficAdminService } from './traffic-admin.service.js';

@Module({
  controllers: [TrafficAdminController],
  providers: [TrafficAdminService],
})
export class TrafficAdminModule {}
