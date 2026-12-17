import { NotificationsController } from './notifications.controller.js';
import { Module } from '@nestjs/common';

import { PushController } from './push.controller.js';
import { PushService } from './push.service.js';

// The app's push token route (API and public API). The daily sender is
// PushSenderModule, in the worker: the route's JwtAuthGuard needs the auth
// module, which the worker doesn't load.
@Module({
  controllers: [PushController, NotificationsController],
  providers: [PushService],
})
export class PushModule {}
