import { Module } from '@nestjs/common';

import { PushSenderService } from './push-sender.service.js';

// The daily push sender, for the worker and `dist/push-send`
@Module({
  providers: [PushSenderService],
  exports: [PushSenderService],
})
export class PushSenderModule {}
