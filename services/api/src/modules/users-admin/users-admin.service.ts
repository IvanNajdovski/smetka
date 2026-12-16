import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { sql } from 'drizzle-orm';

import { AdminUserFilterEnum, UserRoleEnum } from '@smetka/shared-types';
import type { IAdminPage, IAdminUser } from '@smetka/shared-types';
import type { TAdminListQuery, TUpdateAdminUserInput } from '@smetka/validation';
import { escapeLike, filterCountColumns, parseFilterKeys, splitCounts, whereAll } from '../../common/search/admin-search.helpers.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { deleteAccountData } from '../auth/account-data.js';

const USER_FILTER_SQL: Record<AdminUserFilterEnum, string> = {
  [AdminUserFilterEnum.Admin]: `u.role = 'admin'`,
  [AdminUserFilterEnum.Disabled]: `u.disabled_at is not null`,
  [AdminUserFilterEnum.Unverified]: `not u.email_verified`,
};

type TUserRow = {
  id: string;
  email: string;
  role: UserRoleEnum;
  email_verified: boolean;
  created_at: string;
  last_login_at: string | null;
  disabled_at: string | null;
  disabled_reason: string | null;
  receipt_count: number;
  list_count: number;
  followed_count: number;
};

const toAdminUser = (r: TUserRow): IAdminUser => ({
  id: r.id,
  email: r.email,
  role: r.role,
  emailVerified: r.email_verified,
  createdAt: new Date(r.created_at).toISOString(),
  lastLoginAt: r.last_login_at ? new Date(r.last_login_at).toISOString() : null,
  disabledAt: r.disabled_at ? new Date(r.disabled_at).toISOString() : null,
  disabledReason: r.disabled_reason,
  receiptCount: Number(r.receipt_count),
  listCount: Number(r.list_count),
  followedCount: Number(r.followed_count),
});

// Admin > Users: people's accounts (never the system actors), newest first,
// paged in SQL. Disabling bumps token_version, so the account's logins stop
// working on their next request; enabling lets it log in again.
@Injectable()
export class UsersAdminService {
  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  async page(q: TAdminListQuery): Promise<IAdminPage<IAdminUser, AdminUserFilterEnum>> {
    const filters = parseFilterKeys(q.filter, Object.values(AdminUserFilterEnum));
    const term = (q.search ?? '').trim();
    const conditions = [
      sql`u.role <> 'system'`,
      term ? sql`u.email ilike ${`%${escapeLike(term)}%`}` : undefined,
      ...filters.map((f) => sql.raw(USER_FILTER_SQL[f])),
    ];
    const where = whereAll(conditions);
    const [rows, [counts]] = await Promise.all([
      this.db.execute<TUserRow>(sql`
        select u.id, u.email, u.role, u.email_verified, u.created_at, u.last_login_at, u.disabled_at, u.disabled_reason,
          (select count(*) from receipts r where r.user_id = u.id)::int as receipt_count,
          (select count(*) from shopping_lists l where l.user_id = u.id)::int as list_count,
          (select count(*) from user_product_stats s where s.user_id = u.id and not s.muted)::int as followed_count
        from app_users u ${where}
        order by u.created_at desc, u.id
        limit ${q.limit} offset ${q.offset}
      `),
      this.db.execute<Record<string, number>>(sql`select ${filterCountColumns(USER_FILTER_SQL)} from app_users u ${where}`),
    ]);
    const split = splitCounts<AdminUserFilterEnum>(counts);
    return { items: [...rows].map(toAdminUser), ...split };
  }

  async update(id: string, body: TUpdateAdminUserInput, actorId: string): Promise<IAdminUser> {
    const target = await this.find(id);
    if (id === actorId && (body.disabled === true || body.role === UserRoleEnum.User)) {
      throw new BadRequestException("You can't disable or demote your own account");
    }
    const sets = [];
    if (body.role !== undefined) sets.push(sql`role = ${body.role}`);
    if (body.disabled === true && !target.disabled_at) {
      sets.push(sql`disabled_at = now()`, sql`disabled_reason = ${body.disabledReason ?? null}`, sql`token_version = token_version + 1`);
    } else if (body.disabled === false) {
      sets.push(sql`disabled_at = null`, sql`disabled_reason = null`);
    } else if (body.disabledReason !== undefined && target.disabled_at) {
      sets.push(sql`disabled_reason = ${body.disabledReason}`);
    }
    if (sets.length) {
      await this.db.execute(sql`update app_users set ${sql.join(sets, sql`, `)} where id = ${id}`);
    }
    // a disabled account's devices stay signed out if it's enabled again
    if (body.disabled === true && !target.disabled_at) {
      await this.db.execute(sql`update auth_sessions set revoked_at = now() where user_id = ${id} and revoked_at is null`);
    }
    return toAdminUser(await this.find(id));
  }

  async remove(id: string, actorId: string): Promise<void> {
    if (id === actorId) throw new BadRequestException("You can't delete your own account here");
    const target = await this.find(id);
    if (target.role !== UserRoleEnum.User) {
      throw new BadRequestException('Make the account a user first: an admin is named on review decisions');
    }
    await deleteAccountData(this.db, id);
  }

  private async find(id: string): Promise<TUserRow> {
    const [row] = [
      ...(await this.db.execute<TUserRow>(sql`
        select u.id, u.email, u.role, u.email_verified, u.created_at, u.last_login_at, u.disabled_at, u.disabled_reason,
          (select count(*) from receipts r where r.user_id = u.id)::int as receipt_count,
          (select count(*) from shopping_lists l where l.user_id = u.id)::int as list_count,
          (select count(*) from user_product_stats s where s.user_id = u.id and not s.muted)::int as followed_count
        from app_users u where u.id = ${id} and u.role <> 'system'
      `)),
    ];
    if (!row) throw new NotFoundException('No such user');
    return row;
  }
}
