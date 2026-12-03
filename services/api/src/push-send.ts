import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';

import { DatabaseModule } from './modules/database/database.module.js';
import { PushSenderService } from './modules/push/push-sender.service.js';
import { PushSenderModule } from './modules/push/push-sender.module.js';

// The day's push notifications by hand: `node dist/push-send [YYYY-MM-DD]`
// from services/api (default: today in Skopje). The worker runs the same
// after each day's price refresh. Needs PUSH_ENABLED=true; PUSH_DRY_RUN=true
// stores the rows without sending. A day already sent to a user is skipped.
@Module({ imports: [ConfigModule.forRoot({ isGlobal: true }), DatabaseModule, PushSenderModule] })
class PushSendModule {}

const day = process.argv[2] ?? new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Skopje' });
const app = await NestFactory.createApplicationContext(PushSendModule, { logger: ['error', 'warn', 'log'] });
const sender = app.get(PushSenderService);
if (!sender.isEnabled) console.error('PUSH_ENABLED is not true: nothing sent');
else console.log(JSON.stringify(await sender.sendDaily(day)));
await app.close();
// the database pool keeps the process alive after close
process.exit(0);
