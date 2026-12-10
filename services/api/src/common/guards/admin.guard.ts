import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

import { UserRoleEnum } from '@smetka/shared-types';
import type { IAuthenticatedUser } from './jwt-auth.guard.js';

// Must run after JwtAuthGuard has populated request.user — stack as
// @UseGuards(JwtAuthGuard, AdminGuard), in that order, at the controller
// class level (same class-level pattern as WatchlistController). The role is
// the account's current one (JwtAuthGuard reads it from the row).
@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<FastifyRequest & { user?: IAuthenticatedUser }>();
    if (request.user?.role !== UserRoleEnum.Admin) {
      throw new ForbiddenException('Admin access required');
    }
    return true;
  }
}
