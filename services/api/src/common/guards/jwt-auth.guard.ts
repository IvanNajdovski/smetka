import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { FastifyRequest } from 'fastify';

import type { UserRoleEnum } from '@smetka/shared-types';

// the shape of the access-token payload signed in AuthService.login. `role`
// is stamped in at sign-in time rather than looked up per-request in
// AdminGuard — simplest option, matches this minimal-payload pattern, but
// means a role change needs re-login to take effect (see AdminGuard).
export interface IAuthenticatedUser {
  sub: string;
  email: string;
  role: UserRoleEnum;
}

type TRequestWithUser = FastifyRequest & { user?: IAuthenticatedUser };

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<TRequestWithUser>();
    const token = this.extractToken(request);
    if (!token) {
      throw new UnauthorizedException('Missing bearer token');
    }

    try {
      request.user = this.jwtService.verify<IAuthenticatedUser>(token);
      return true;
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
  }

  private extractToken(request: FastifyRequest): string | undefined {
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) return undefined;
    return header.slice('Bearer '.length);
  }
}
