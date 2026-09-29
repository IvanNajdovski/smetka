import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { asc, eq } from 'drizzle-orm';

import type { IChain } from '@smetka/shared-types';
import type { TUpdateChainInput } from '@smetka/validation';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { chains } from '../database/schema.js';

/** admin CRUD for the `chains` table — same shape as CatalogAdminService's
 *  brand endpoints (partial-update PATCH + separate logo/image upload
 *  slots), just for the 9-or-so retail chains instead of ~3,000 brands, so
 *  no pagination/search is needed here. */
@Injectable()
export class ChainsAdminService {
  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  async list(): Promise<IChain[]> {
    const rows = await this.db.select().from(chains).orderBy(asc(chains.name));
    return rows.map(this.toIChain);
  }

  async update(chainId: string, body: TUpdateChainInput): Promise<IChain> {
    const patch: Partial<typeof chains.$inferInsert> = {};
    if (body.websiteUrl !== undefined) patch.websiteUrl = body.websiteUrl;
    if (body.enabled !== undefined) patch.enabled = body.enabled;
    const [updated] = await this.db.update(chains).set(patch).where(eq(chains.id, chainId)).returning();
    if (!updated) {
      throw new NotFoundException('Chain not found');
    }
    return this.toIChain(updated);
  }

  async updateAsset(chainId: string, field: 'logoUrl' | 'imageUrl', url: string): Promise<IChain> {
    const [updated] = await this.db
      .update(chains)
      .set({ [field]: url })
      .where(eq(chains.id, chainId))
      .returning();
    if (!updated) {
      throw new NotFoundException('Chain not found');
    }
    return this.toIChain(updated);
  }

  private toIChain(row: typeof chains.$inferSelect): IChain {
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      websiteUrl: row.websiteUrl ?? undefined,
      logoUrl: row.logoUrl ?? undefined,
      imageUrl: row.imageUrl ?? undefined,
      enabled: row.enabled,
    };
  }
}
