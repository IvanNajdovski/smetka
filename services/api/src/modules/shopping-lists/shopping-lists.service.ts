import { randomBytes } from 'node:crypto';

import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { and, desc, eq, getTableColumns, sql } from 'drizzle-orm';

import type { ISavedShoppingList, ISharedShoppingList, IShoppingListLine } from '@smetka/shared-types';
import { SHOPPING_LISTS_MAX, SHOPPING_LIST_MAX_LINES, SHOPPING_LIST_SHARE_TOKEN_PATTERN } from '@smetka/validation';
import type { TOrganizeListsInput, TCreateShoppingListInput, TUpdateShoppingListInput } from '@smetka/validation';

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
  icon: row.icon,
  accent: row.accent,
  budget: row.budget,
  pinned: row.pinned,
  archived: row.archived,
  tripSources: row.tripSources ?? undefined,
  forKids: row.forKids,
  preferredChainId: row.preferredChainId,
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
    const rows = await this.db
      .select(listColumns)
      .from(shoppingLists)
      .where(eq(shoppingLists.userId, userId))
      .orderBy(desc(shoppingLists.updatedAt));
    return rows.map(toList);
  }

  async create(userId: string, input: TCreateShoppingListInput): Promise<ISavedShoppingList> {
    const [{ count }] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(shoppingLists)
      .where(and(eq(shoppingLists.userId, userId), sql`${shoppingLists.tripSources} is null`));
    if (count >= SHOPPING_LISTS_MAX) throw new BadRequestException(`At most ${SHOPPING_LISTS_MAX} lists`);
    const items = input.fromFavourites ? await this.favourites(userId) : (input.items ?? []);
    const [row] = await this.db
      .insert(shoppingLists)
      .values({
        userId,
        name: input.name,
        items,
        icon: input.icon,
        accent: input.accent,
        budget: input.budget,
        pinned: input.pinned,
        archived: input.archived,
        forKids: input.forKids,
        preferredChainId: input.preferredChainId,
      })
      .returning(listColumns);
    return toList(row);
  }

  async update(userId: string, id: string, input: TUpdateShoppingListInput): Promise<ISavedShoppingList> {
    const [row] = await this.db
      .update(shoppingLists)
      .set({
        icon: input.icon,
        accent: input.accent,
        budget: input.budget,
        pinned: input.pinned,
        archived: input.archived === undefined ? undefined : sql`case when ${shoppingLists.tripSources} is null then ${input.archived}::boolean else ${shoppingLists.archived} end`,
        ...(input.forKids !== undefined ? { forKids: input.forKids } : {}),
        ...(input.preferredChainId !== undefined ? { preferredChainId: input.preferredChainId } : {}),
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

  // Lock this account's lists in a stable order. A stale preview must never
  // move a product or mark a newer quantity as bought.
  async organize(userId: string, input: TOrganizeListsInput): Promise<ISavedShoppingList[]> {
    return this.db.transaction(async (tx) => {
      const rows = await tx
        .select(listColumns)
        .from(shoppingLists)
        .where(eq(shoppingLists.userId, userId))
        .orderBy(shoppingLists.id)
        .for('update');
      const lists = rows.map(toList);
      const get = (id: string) => {
        const list = lists.find((l) => l.id === id);
        if (!list) throw new NotFoundException('List not found');
        return list;
      };
      const sources = input.sources.map(({ id, lines }) => {
        const list = get(id);
        if (
          list.items.length !== lines.length ||
          list.items.some(
            (item) =>
              !lines.some(
                (l) =>
                  l.id === item.id && l.addedAt === item.addedAt && l.qty === item.qty && l.checked === item.checked,
              ),
          )
        )
          throw new ConflictException('List changed');
        return list;
      });
      const changes: ISavedShoppingList[] = [];
      const save = async (list: ISavedShoppingList, patch: Pick<Partial<TListRow>, 'items' | 'archived'>) => {
        const [row] = await tx
          .update(shoppingLists)
          .set({
            ...patch,
            updatedAt: sql`greatest(clock_timestamp(), ${shoppingLists.updatedAt} + interval '1 millisecond')`,
          })
          .where(and(eq(shoppingLists.id, list.id), eq(shoppingLists.userId, userId)))
          .returning(listColumns);
        changes.push(toList(row));
      };
      const first = sources[0];
      if (input.mode === 'finish') {
        // a trip started from searched products alone has no sources
        if (!first?.tripSources || first.archived) throw new BadRequestException('Not an active trip');
        const bought = new Set(first.items.filter((i) => i.checked).map((i) => i.id));
        for (const source of first.tripSources) {
          const list = lists.find((l) => l.id === source.id);
          if (!list) continue;
          let changed = false;
          const items = list.items.map((item) => {
            const original = source.lines.find((l) => l.id === item.id);
            if (!original || !bought.has(item.id) || item.checked) return item;
            if (original.addedAt !== item.addedAt || original.qty !== item.qty)
              throw new ConflictException('Source changed');
            changed = true;
            return { ...item, checked: true };
          });
          if (changed) await save(list, { items });
        }
        await save(first, { archived: true });
        return changes.reverse();
      }
      const split = input.mode === 'move' || input.mode === 'copy';
      const chosen = new Set(input.selected);
      const target = input.destination ? get(input.destination) : undefined;
      if (target?.tripSources || sources.some((s) => s.tripSources))
        throw new BadRequestException('Use original lists');
      const items = new Map<string, IShoppingListLine>((target?.items ?? []).map((i) => [i.id, i]));
      for (const list of sources) {
        for (const item of list.items) {
          if (split ? !chosen.has(item.id) : item.checked) continue;
          if (input.mode === 'trip' && input.excluded?.includes(item.id)) continue;
          const previous = items.get(item.id);
          if (previous?.checked) throw new ConflictException('Destination already has a completed line');
          items.set(item.id, { ...item, qty: item.qty + (previous?.qty ?? 0), checked: false });
        }
      }
      if (split && [...chosen].some((id) => !first.items.some((item) => item.id === id)))
        throw new ConflictException('Missing product');
      if (input.mode === 'trip')
        for (const extra of input.extras ?? [])
          if (!items.has(extra.id)) items.set(extra.id, { ...extra, checked: false });
      if (!split) for (const item of items.values()) item.qty = input.quantities?.[item.id] ?? item.qty;
      const lines = [...items.values()];
      if (!lines.length || lines.length > SHOPPING_LIST_MAX_LINES || lines.some((i) => i.qty > 99))
        throw new BadRequestException('List limits exceeded');
      if (input.mode === 'move') await save(first, { items: first.items.filter((i) => !chosen.has(i.id)) });
      if (input.mode === 'merge' && input.archiveSources)
        for (const list of sources) await save(list, { archived: true });
      if (target) await save(target, { items: lines });
      else {
        if (lists.filter((l) => !l.tripSources).length >= SHOPPING_LISTS_MAX && input.mode !== 'trip')
          throw new BadRequestException('List limit');
        // finished trips stay as history; only the ones under way count
        if (input.mode === 'trip' && lists.filter((l) => l.tripSources && !l.archived).length >= SHOPPING_LISTS_MAX)
          throw new BadRequestException('Trip limit');
        const tripSources =
          input.mode === 'trip'
            ? sources.map((s) => ({
                id: s.id,
                name: s.name,
                lines: s.items.filter((i) => !i.checked).map(({ id, qty, addedAt }) => ({ id, qty, addedAt })),
              }))
            : null;
        const [row] = await tx
          .insert(shoppingLists)
          .values({
            userId,
            name: input.name!,
            items: lines,
            tripSources,
            icon: tripSources ? '🛒' : split ? first.icon : '🧺',
            budget: input.mode === 'trip' ? (input.budget ?? null) : null,
            accent: split ? first.accent : null,
          })
          .returning(listColumns);
        changes.push(toList(row));
      }
      return changes.reverse();
    });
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
        shareToken: isShared
          ? sql`coalesce(${shoppingLists.shareToken}, ${randomBytes(16).toString('base64url')})`
          : null,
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
      .where(
        and(
          eq(userProductStats.userId, userId),
          eq(userProductStats.muted, false),
          eq(goldProducts.status, 'released'),
        ),
      )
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
