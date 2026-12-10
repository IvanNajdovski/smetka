import { createHash, randomBytes } from 'node:crypto';

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import bcrypt from 'bcryptjs';
import { and, eq, gt, inArray, isNull, lt, ne, sql } from 'drizzle-orm';

import { UserRoleEnum } from '@smetka/shared-types';
import type { IAccountExport, IAppUser, IAuthTokens } from '@smetka/shared-types';
import type {
  TChangeEmailInput,
  TChangePasswordInput,
  TDeleteAccountInput,
  TForgotPasswordInput,
  TLoginInput,
  TRegisterInput,
  TResetPasswordInput,
} from '@smetka/validation';
import { MailService } from '../../common/mail/mail.service.js';
import type { IMailMessage } from '../../common/mail/mail.service.js';
import { isUniqueViolation } from '../../common/utils/postgres-error.utils.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { appUsers, authSessions, authTokens } from '../database/schema.js';
import { deleteAccountData, exportAccountData } from './account-data.js';
import { accountEmail, accountLink, emailChangedNotice } from './auth-emails.js';
import type { TAccountEmail, TMailLocale } from './auth-emails.js';
import {
  EMAIL_CHANGE_TOKEN_TTL_MS,
  REFRESH_REUSE_GRACE_MS,
  RESET_TOKEN_TTL_MS,
  SESSION_IDLE_TTL_MS,
  SESSION_MAX_AGE_DAYS,
  VERIFY_TOKEN_TTL_MS,
} from './auth.constants.js';

type TUserRow = typeof appUsers.$inferSelect;

/** sha256 of an emailed token: the only form the database keeps */
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @Inject('DRIZZLE_DB') private readonly db: TDrizzleDB,
    private readonly jwtService: JwtService,
    private readonly mail: MailService,
  ) {}

  async register(input: TRegisterInput) {
    // stored lower-case; the unique index is case-sensitive, so an older
    // mixed-case row is checked first
    const email = input.email.trim().toLowerCase();
    if (await this.findByEmail(email)) throw new ConflictException('Email already registered');
    const passwordHash = await bcrypt.hash(input.password, 10);
    let user: TUserRow;
    try {
      [user] = await this.db
        .insert(appUsers)
        .values({ email, passwordHash, homeCity: input.homeCity })
        .returning();
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Email already registered');
      }
      throw error;
    }
    // the account works at once; the confirm link only marks the address as theirs
    await this.sendTokenEmail(user, 'verify', input.locale ?? 'mk');
    return this.toPublicUser(user);
  }

  async login(input: TLoginInput, device?: string): Promise<IAuthTokens> {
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
    // after the password check, so a disabled address can't be probed
    if (user.disabledAt) {
      throw new ForbiddenException('Account disabled');
    }
    await this.db.update(appUsers).set({ lastLoginAt: new Date() }).where(eq(appUsers.id, user.id));
    return this.startSession(user, device);
  }

  /** a device's refresh token for the next pair; the old one is used up.
   *  An ended, expired or unknown token gets 401 and the app signs out. */
  async refresh(refreshToken: string): Promise<IAuthTokens> {
    const hash = hashToken(refreshToken);
    const now = new Date();
    const next = randomBytes(32).toString('base64url');
    // one statement, so two refreshes with the same token can't both win
    const [session] = await this.db
      .update(authSessions)
      .set({
        previousHash: hash,
        refreshHash: hashToken(next),
        rotatedAt: now,
        expiresAt: sql`least(${new Date(now.getTime() + SESSION_IDLE_TTL_MS).toISOString()}::timestamptz, ${authSessions.createdAt} + make_interval(days => ${SESSION_MAX_AGE_DAYS}))`,
      })
      .where(and(eq(authSessions.refreshHash, hash), isNull(authSessions.revokedAt), gt(authSessions.expiresAt, now)))
      .returning({ id: authSessions.id, userId: authSessions.userId });
    if (!session) {
      await this.endSessionOnReuse(hash, now);
      throw new UnauthorizedException('Signed out');
    }
    const user = await this.findById(session.userId);
    if (!user || user.disabledAt || user.role === UserRoleEnum.System) {
      await this.db.update(authSessions).set({ revokedAt: now }).where(eq(authSessions.id, session.id));
      throw new UnauthorizedException('Signed out');
    }
    return { accessToken: this.signFor(user, session.id), refreshToken: next };
  }

  /** signing out on this device: its session ends. Answers the same for an
   *  unknown token, so there's nothing to learn from it. */
  async logout(refreshToken: string): Promise<{ ok: true }> {
    await this.db
      .update(authSessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(authSessions.refreshHash, hashToken(refreshToken)), isNull(authSessions.revokedAt)));
    return { ok: true };
  }

  async getMe(userId: string) {
    const user = await this.findById(userId);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    return this.toPublicUser(user);
  }

  /** Always succeeds from the caller's side, so nobody can learn whether
   *  an address has an account. Disabled and system accounts get nothing. */
  async forgotPassword(input: TForgotPasswordInput): Promise<{ ok: true }> {
    const user = await this.findByEmail(input.email);
    if (user && !user.disabledAt && user.role !== UserRoleEnum.System) {
      await this.sendTokenEmail(user, 'reset', input.locale);
    }
    return { ok: true };
  }

  /** a valid reset link sets the password, confirms the address (the link
   *  reached it) and signs out every device */
  async resetPassword(input: TResetPasswordInput): Promise<{ ok: true }> {
    const passwordHash = await bcrypt.hash(input.password, 10);
    await this.db.transaction(async (tx) => {
      const { userId } = await this.useToken(tx, input.token, ['reset']);
      await tx
        .update(appUsers)
        .set({ passwordHash, emailVerified: true, tokenVersion: sql`${appUsers.tokenVersion} + 1` })
        .where(eq(appUsers.id, userId));
      await tx.update(authSessions).set({ revokedAt: new Date() }).where(and(eq(authSessions.userId, userId), isNull(authSessions.revokedAt)));
      // any other reset link still out there stops working too
      await tx
        .update(authTokens)
        .set({ usedAt: new Date() })
        .where(and(eq(authTokens.userId, userId), eq(authTokens.purpose, 'reset'), isNull(authTokens.usedAt)));
    });
    return { ok: true };
  }

  /** a confirm link: the first confirmation of the address, or a new
   *  address (the account moves to it, and the old one gets a notice) */
  async verifyEmail(token: string): Promise<{ ok: true }> {
    const moved = await this.db.transaction(async (tx) => {
      const used = await this.useToken(tx, token, ['verify', 'email']);
      if (used.purpose === 'verify') {
        await tx.update(appUsers).set({ emailVerified: true }).where(eq(appUsers.id, used.userId));
        return null;
      }
      const newEmail = used.newEmail ?? '';
      const [taken] = await tx.select({ id: appUsers.id }).from(appUsers).where(sql`lower(${appUsers.email}) = lower(${newEmail})`);
      if (taken && taken.id !== used.userId) throw new ConflictException('Email already registered');
      const [before] = await tx.select({ email: appUsers.email }).from(appUsers).where(eq(appUsers.id, used.userId));
      await tx.update(appUsers).set({ email: newEmail, emailVerified: true }).where(eq(appUsers.id, used.userId));
      return { oldEmail: before?.email ?? '', newEmail, locale: (used.locale ?? 'mk') as TMailLocale };
    });
    if (moved?.oldEmail) await this.sendSafely(emailChangedNotice(moved.locale, moved.oldEmail, moved.newEmail), 'email changed');
    return { ok: true };
  }

  /** a new address for the account: nothing changes until the link sent to
   *  it is opened (verifyEmail) */
  async changeEmail(userId: string, input: TChangeEmailInput): Promise<{ ok: true }> {
    const user = await this.findById(userId);
    if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid credentials');
    }
    const newEmail = input.newEmail.trim().toLowerCase();
    if (newEmail === user.email.toLowerCase()) throw new BadRequestException('That is already your email');
    const taken = await this.findByEmail(newEmail);
    if (taken) throw new ConflictException('Email already registered');
    await this.sendTokenEmail(user, 'email', input.locale, newEmail);
    return { ok: true };
  }

  async resendVerification(userId: string, locale: TMailLocale): Promise<{ ok: true }> {
    const user = await this.findById(userId);
    if (!user) throw new UnauthorizedException('User not found');
    if (!user.emailVerified) await this.sendTokenEmail(user, 'verify', locale);
    return { ok: true };
  }

  /** a new password from inside the account; every device is signed out,
   *  and this one gets a fresh session */
  async changePassword(userId: string, input: TChangePasswordInput, device?: string): Promise<IAuthTokens> {
    const user = await this.findById(userId);
    if (!user || !(await bcrypt.compare(input.currentPassword, user.passwordHash))) {
      throw new UnauthorizedException('Invalid credentials');
    }
    const passwordHash = await bcrypt.hash(input.newPassword, 10);
    const [updated] = await this.db
      .update(appUsers)
      .set({ passwordHash, tokenVersion: sql`${appUsers.tokenVersion} + 1` })
      .where(eq(appUsers.id, userId))
      .returning();
    await this.db.update(authSessions).set({ revokedAt: new Date() }).where(and(eq(authSessions.userId, userId), isNull(authSessions.revokedAt)));
    return this.startSession(updated, device);
  }

  /** the account and everything it holds, gone; the password is asked again */
  async deleteAccount(userId: string, input: TDeleteAccountInput): Promise<void> {
    const user = await this.findById(userId);
    if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid credentials');
    }
    if (user.role !== UserRoleEnum.User) {
      // an admin's name is on review decisions; an admin removes it in Admin > Users
      throw new ForbiddenException('Admin accounts are removed by another admin');
    }
    await deleteAccountData(this.db, userId);
  }

  async exportAccount(userId: string): Promise<IAccountExport> {
    const user = await this.findById(userId);
    if (!user) throw new UnauthorizedException('User not found');
    return { exportedAt: new Date().toISOString(), account: this.toPublicUser(user), ...(await exportAccountData(this.db, userId)) };
  }

  private signFor(user: TUserRow, sessionId: string): string {
    return this.jwtService.sign({ sub: user.id, email: user.email, role: user.role, tv: user.tokenVersion, sid: sessionId });
  }

  /** a new device session: its row (the refresh token's hash) and the first pair */
  private async startSession(user: TUserRow, device?: string): Promise<IAuthTokens> {
    const refreshToken = randomBytes(32).toString('base64url');
    const now = Date.now();
    const [session] = await this.db
      .insert(authSessions)
      .values({
        userId: user.id,
        refreshHash: hashToken(refreshToken),
        device: device?.slice(0, 200) || null,
        expiresAt: new Date(now + SESSION_IDLE_TTL_MS),
      })
      .returning({ id: authSessions.id });
    // this account's sessions that ran out over a month ago, tidied as it signs in
    await this.db
      .delete(authSessions)
      .where(and(eq(authSessions.userId, user.id), ne(authSessions.id, session.id), lt(authSessions.expiresAt, new Date(now - 30 * 24 * 60 * 60 * 1000))));
    return { accessToken: this.signFor(user, session.id), refreshToken };
  }

  /** a refresh token that was already swapped: harmless right after the swap
   *  (two tabs, a retry), a stolen copy later on, which ends the session */
  private async endSessionOnReuse(hash: string, now: Date): Promise<void> {
    const [stale] = await this.db
      .select({ id: authSessions.id, rotatedAt: authSessions.rotatedAt })
      .from(authSessions)
      .where(and(eq(authSessions.previousHash, hash), isNull(authSessions.revokedAt)));
    if (stale && now.getTime() - stale.rotatedAt.getTime() > REFRESH_REUSE_GRACE_MS) {
      await this.db.update(authSessions).set({ revokedAt: now }).where(eq(authSessions.id, stale.id));
      this.logger.warn(`refresh token reused after rotation: session ${stale.id} ended`);
    }
  }

  /** a new single-use token, stored hashed, and the email with its link
   *  (to the account's address, or to newEmail for a change of address) */
  private async sendTokenEmail(user: TUserRow, purpose: TAccountEmail, locale: TMailLocale, newEmail?: string): Promise<void> {
    const token = randomBytes(32).toString('base64url');
    const ttl = purpose === 'reset' ? RESET_TOKEN_TTL_MS : purpose === 'email' ? EMAIL_CHANGE_TOKEN_TTL_MS : VERIFY_TOKEN_TTL_MS;
    await this.db.insert(authTokens).values({
      userId: user.id,
      purpose,
      newEmail: newEmail ?? null,
      locale,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + ttl),
    });
    const to = newEmail ?? user.email;
    await this.sendSafely(accountEmail(purpose, locale, to, accountLink(purpose, locale, token)), purpose);
  }

  /** a mail outage mustn't break sign-up or a change; the user can ask again */
  private async sendSafely(message: IMailMessage, what: string): Promise<void> {
    try {
      await this.mail.send(message);
    } catch (error) {
      this.logger.error(`account email (${what}) failed: ${(error as Error).message}`);
    }
  }

  /** marks an unused, unexpired token of one of these purposes used */
  private async useToken(tx: Pick<TDrizzleDB, 'update'>, token: string, purposes: TAccountEmail[]) {
    const [row] = await tx
      .update(authTokens)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(authTokens.tokenHash, hashToken(token)),
          inArray(authTokens.purpose, purposes),
          isNull(authTokens.usedAt),
          gt(authTokens.expiresAt, new Date()),
        ),
      )
      .returning({ userId: authTokens.userId, purpose: authTokens.purpose, newEmail: authTokens.newEmail, locale: authTokens.locale });
    if (!row) throw new BadRequestException('This link has expired or was already used');
    return row;
  }

  private async findByEmail(email: string) {
    // addresses are stored as typed; match them the way people type them
    const [user] = await this.db.select().from(appUsers).where(sql`lower(${appUsers.email}) = lower(${email})`);
    return user;
  }

  private async findById(id: string) {
    const [user] = await this.db.select().from(appUsers).where(eq(appUsers.id, id));
    return user;
  }

  private toPublicUser(user: TUserRow): IAppUser {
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
