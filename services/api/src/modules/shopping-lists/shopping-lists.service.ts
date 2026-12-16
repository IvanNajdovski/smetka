import { randomBytes } from 'node:crypto';

import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { and, desc, eq, getTableColumns, sql } from 'drizzle-orm';

import type { ISavedShoppingList, ISharedShoppingList, IShoppingListLine } from '@smetka/shared-types';
import { SHOPPING_LISTS_MAX, SHOPPING_LIST_MAX_LINES, SHOPPING_LIST_SHARE_TOKEN_PATTERN } from '@smetka/validation';
import type { TCreateShoppingListInput, TUpdateShoppingListInput } from '@smetka/validation';

import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { goldProducts, shoppingLists, userProductStats } from '../database/schema.js';

type TListRow = typeof shoppingLists.$inferSelect;

// An import can commit concurrently with a merge, after the merge scanned
// saved rows. Resolve again on read so even that list follows the keeper.
const listColumns = {
  ...getTableColumns(shoppingLists),
  items: sql<IShoppingListLine[]>`resolve_list_items(${shoppingLists.items})`.as('items'),
};

const toList = (row: TListRow): ISavedShoppingList => ({
  id: row.id,
  name: row.name,
  items: (row.items as IShoppingListLine[]) ?? [],
  updatedAt: row.updatedAt.toISOString(),
  ...(row.shareToken ? { shareToken: row.shareToken } : {}),
});

/** A signed-in user's saved shopping lists. The web writes a list's lines
 *  whole (it owns their order and ticks); a new list can start from the
 *  user's favourites (followed or bought products, see WatchlistService). */
@Injectable()
export class ShoppingListsService {
  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  async list(userId: string): Promise<ISavedShoppingList[]> {
    const rows = await this.db.select(listColumns).from(shoppingLists).where(eq(shoppingLists.userId, userId)).orderBy(desc(shoppingLists.updatedAt));
    return rows.map(toList);
  }

  async create(userId: string, input: TCreateShoppingListInput): Promise<ISavedShoppingList> {
    const [{ count }] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(shoppingLists)
      .where(eq(shoppingLists.userId, userId));
    if (count >= SHOPPING_LISTS_MAX) throw new BadRequestException(`At most ${SHOPPING_LISTS_MAX} lists`);
    const items = input.fromFavourites ? await this.favourites(userId) : (input.items ?? []);
    const [row] = await this.db.insert(shoppingLists).values({ userId, name: input.name, items }).returning(listColumns);
    return toList(row);
  }

  async update(userId: string, id: string, input: TUpdateShoppingListInput): Promise<ISavedShoppingList> {
    const [row] = await this.db
      .update(shoppingLists)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.items !== undefined ? { items: input.items } : {}),
        // Clients receive milliseconds. Advance even on two writes in one clock tick.
        updatedAt: sql`greatest(clock_timestamp(), ${shoppingLists.updatedAt} + interval '1 millisecond')`,
      })
      .where(
        and(
          eq(shoppingLists.id, id),
          eq(shoppingLists.userId, userId),
          // Older clients omit this field. New clients compare and write atomically.
          input.expectedUpdatedAt
            ? sql`date_trunc('milliseconds', ${shoppingLists.updatedAt}) = ${input.expectedUpdatedAt}::timestamptz`
            : undefined,
        ),
      )
      .returning(listColumns);
    if (!row && input.expectedUpdatedAt) {
      const [current] = await this.db
        .select()
        .from(shoppingLists)
        .where(and(eq(shoppingLists.id, id), eq(shoppingLists.userId, userId)));
      if (current) throw new ConflictException('List changed');
    }
    if (!row) throw new NotFoundException('List not found');
    return toList(row);
  }

  async remove(userId: string, id: string): Promise<{ id: string }> {
    const [row] = await this.db
      .delete(shoppingLists)
      .where(and(eq(shoppingLists.id, id), eq(shoppingLists.userId, userId)))
      .returning({ id: shoppingLists.id });
    if (!row) throw new NotFoundException('List not found');
    return row;
  }

  /** turns the list's read-only share link on (the same code while it stays
   *  on) or off; turning it on again makes a new code, so an old link stays dead.
   *  Doesn't touch updatedAt: sharing isn't an edit. */
  async setShared(userId: string, id: string, isShared: boolean): Promise<ISavedShoppingList> {
    const [row] = await this.db
      .update(shoppingLists)
      .set({
        shareToken: isShared ? sql`coalesce(${shoppingLists.shareToken}, ${randomBytes(16).toString('base64url')})` : null,
      })
      .where(and(eq(shoppingLists.id, id), eq(shoppingLists.userId, userId)))
      .returning(listColumns);
    if (!row) throw new NotFoundException('List not found');
    return toList(row);
  }

  /** a list opened from its share link, for anyone: the name and lines only */
  async shared(token: string): Promise<ISharedShoppingList> {
    if (!SHOPPING_LIST_SHARE_TOKEN_PATTERN.test(token)) throw new NotFoundException('List not found');
    const [row] = await this.db.select(listColumns).from(shoppingLists).where(eq(shoppingLists.shareToken, token));
    if (!row) throw new NotFoundException('List not found');
    return { name: row.name, items: (row.items as IShoppingListLine[]) ?? [], updatedAt: row.updatedAt.toISOString() };
  }

  /** the user's followed products (released gold only) as list lines,
   *  most recently bought first */
  private async favourites(userId: string): Promise<IShoppingListLine[]> {
    const rows = await this.db
      .select({
        id: goldProducts.id,
        name: goldProducts.canonicalName,
        nameEn: goldProducts.canonicalNameEn,
        imageUrl: goldProducts.imageUrl,
      })
      .from(userProductStats)
      .innerJoin(goldProducts, eq(goldProducts.id, userProductStats.goldProductId))
      .where(and(eq(userProductStats.userId, userId), eq(userProductStats.muted, false), eq(goldProducts.status, 'released')))
      .orderBy(sql`${userProductStats.lastPurchasedAt} desc nulls last`, desc(userProductStats.updatedAt))
      .limit(SHOPPING_LIST_MAX_LINES);
    const now = Date.now();
    return rows.map((r, i) => ({
      id: r.id,
      qty: 1,
      checked: false,
      name: r.name,
      ...(r.nameEn ? { nameEn: r.nameEn } : {}),
      ...(r.imageUrl ? { imageUrl: r.imageUrl } : {}),
      addedAt: now + i,
    }));
  }
}
