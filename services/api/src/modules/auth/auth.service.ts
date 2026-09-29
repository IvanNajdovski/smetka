import { ConflictException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';

import { UserRoleEnum } from '@smetka/shared-types';
import type { TLoginInput, TRegisterInput } from '@smetka/validation';
import { isUniqueViolation } from '../../common/utils/postgres-error.utils.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { appUsers } from '../database/schema.js';

@Injectable()
export class AuthService {
  constructor(
    @Inject('DRIZZLE_DB') private readonly db: TDrizzleDB,
    private readonly jwtService: JwtService,
  ) {}

  async register(input: TRegisterInput) {
    const passwordHash = await bcrypt.hash(input.password, 10);
    try {
      const [user] = await this.db
        .insert(appUsers)
        .values({
          email: input.email,
          passwordHash,
          homeCity: input.homeCity,
        })
        .returning();
      return this.toPublicUser(user);
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Email already registered');
      }
      throw error;
    }
  }

  async login(input: TLoginInput) {
    const user = await this.findByEmail(input.email);
    // system accounts (Claude Code, ingest scheduler) exist only to be
    // recorded as createdBy/updatedBy — never allowed to sign in, whatever
    // their stored password hash is
    if (!user || user.role === UserRoleEnum.System) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const valid = await bcrypt.compare(input.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const accessToken = this.jwtService.sign({
      sub: user.id,
      email: user.email,
      role: user.role,
    });
    return { accessToken };
  }

  async getMe(userId: string) {
    const user = await this.findById(userId);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    return this.toPublicUser(user);
  }

  private async findByEmail(email: string) {
    const [user] = await this.db.select().from(appUsers).where(eq(appUsers.email, email));
    return user;
  }

  private async findById(id: string) {
    const [user] = await this.db.select().from(appUsers).where(eq(appUsers.id, id));
    return user;
  }

  private toPublicUser(user: typeof appUsers.$inferSelect) {
    const { id, email, homeCity, pushToken, emailVerified, role, createdAt } = user;
    return {
      id,
      email,
      homeCity: homeCity ?? undefined,
      pushToken: pushToken ?? undefined,
      emailVerified,
      role,
      createdAt: createdAt.toISOString(),
    };
  }
}
