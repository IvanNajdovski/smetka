import { Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import { from, mergeMap, type Observable } from 'rxjs';

import { markLogoTones } from './logo-tone.helpers.js';
import { LogoToneService } from './logo-tone.service.js';

/** marks dark-plate logos (`logoOnDark: true`) anywhere in the response, so
 *  no query has to select the flag beside each logo URL */
@Injectable()
export class LogoToneInterceptor implements NestInterceptor {
  constructor(private readonly logoTones: LogoToneService) {}

  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(mergeMap((body) => from(this.logoTones.onDark().then((set) => markLogoTones(body, set)))));
  }
}
