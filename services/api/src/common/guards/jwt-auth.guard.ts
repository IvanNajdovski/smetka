import { CanActivate, ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { FastifyRequest } from 'fastify';

import { sql } from 'drizzle-orm';

import type { UserRoleEnum } from '@smetka/shared-types';
import type { TDrizzleDB } from '../../modules/database/drizzle.provider.js';

// the shape of the access-token payload signed in AuthService. `tv` is the
// account's token_version at login: a password change or reset, or an admin
// disabling the account, bumps it and every earlier login stops working.
// Tokens from before migration 0096 have none and count as 0.
// `sid` is the device's auth_sessions row (migration 0099): signing out or a
// password change ends the session, and its access token stops at once.
// Tokens from before 0099 have none and run out on their own.
export interface IAuthenticatedUser {
  sub: string;
  email: string;
  role: UserRoleEnum;
  exp?: number;
  tv?: number;
  sid?: string;
}

type TRequestWithUser = FastifyRequest & { user?: IAuthenticatedUser };

// Checks the signature, then the account itself (one primary-key read per
// request): it still exists, isn't disabled, and the token is from its
// current version, and its session hasn't ended. `role` comes from the row, so a role change applies at
// once (AdminGuard reads request.user.role).
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    @Inject('DRIZZLE_DB') private readonly db: TDrizzleDB,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<TRequestWithUser>();
    const token = this.extractToken(request);
    if (!token) {
      throw new UnauthorizedException('Missing bearer token');
    }

    let payload: IAuthenticatedUser;
    try {
      payload = this.jwtService.verify<IAuthenticatedUser>(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    const [account] = [
      ...(await this.db.execute<{ role: UserRoleEnum; token_version: number; disabled: boolean; live: boolean }>(sql`
        select role, token_version, disabled_at is not null as disabled,
          (${payload.sid ?? null}::uuid is null or exists (
            select 1 from auth_sessions s where s.id = ${payload.sid ?? null}::uuid and s.user_id = app_users.id and s.revoked_at is null
          )) as live
        from app_users where id = ${payload.sub}
      `)),
    ];
    if (!account || account.disabled || !account.live || Number(account.token_version) !== (payload.tv ?? 0)) {
      throw new UnauthorizedException('Signed out');
    }
    request.user = { ...payload, role: account.role };
    return true;
  }

  private extractToken(request: FastifyRequest): string | undefined {
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) return undefined;
    return header.slice('Bearer '.length);
  }
}
