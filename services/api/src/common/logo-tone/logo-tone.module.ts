import { Global, Module } from '@nestjs/common';

import { LogoToneInterceptor } from './logo-tone.interceptor.js';
import { LogoToneService } from './logo-tone.service.js';

@Global()
@Module({
  providers: [LogoToneService, LogoToneInterceptor],
  exports: [LogoToneService, LogoToneInterceptor],
})
export class LogoToneModule {}
