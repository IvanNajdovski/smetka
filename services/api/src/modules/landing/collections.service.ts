import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { ICollectionList, ICollectionPage, ICollectionSummary } from '@smetka/shared-types';

import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { COLLECTION_BY_SLUG, COLLECTION_PREVIEW_IMAGES, COLLECTIONS, type ICollectionDefinition } from './collections.constants.js';
import { seasonOf, skopjeToday } from './collections.helpers.js';
import { collectionGoldIds } from './collections.queries.js';
import { HERO_CACHE_MS } from './landing.constants.js';
import { LandingService } from './landing.service.js';

/**
 * Seasonal collections (/collections): each one's season, today's product
 * count, lowest price and a few photos, for the home strip, the header link
 * and the collection pages. Products are the compare list's
 * (`/landing/products?collection=`), so they're priced and shown exactly
 * like every other list. Cached like the hero (10 minutes).
 */
@Injectable()
export class CollectionsService {
  private readonly logger = new Logger(CollectionsService.name);
  private listCache?: { at: number; value: Promise<ICollectionList> };

  constructor(
    @Inject('DRIZZLE_DB') private readonly db: TDrizzleDB,
    private readonly landing: LandingService,
  ) {}

  /** every collection, the ones in season first (in the constants' order),
   *  then by when they come back */
  list(): Promise<ICollectionList> {
    if (!this.listCache || Date.now() - this.listCache.at > HERO_CACHE_MS) {
      const value = this.buildList();
      value.catch((e: unknown) => {
        this.logger.warn(`collections failed: ${String(e)}`);
        this.listCache = undefined;
      });
      this.listCache = { at: Date.now(), value };
    }
    return this.listCache.value;
  }

  /** an admin correction: the next request rebuilds the counts */
  forget(slug: string): void {
    this.listCache = undefined;
    this.landing.forgetCollection(slug);
  }

  async page(slug: string): Promise<ICollectionPage> {
    const definition = COLLECTION_BY_SLUG.get(slug);
    if (!definition) throw new NotFoundException('Collection not found');
    const [list, departments] = await Promise.all([this.list(), this.departments(definition)]);
    const collection = list.items.find((c) => c.slug === slug)!;
    const related = list.items.filter((c) => c.active && c.slug !== slug && c.total > 0);
    return { collection, departments, related };
  }

  private async buildList(): Promise<ICollectionList> {
    const today = skopjeToday();
    const withOverrides = await this.landing.hasCollectionCorrections();
    const items = await Promise.all(COLLECTIONS.map((c) => this.summary(c, today, withOverrides)));
    const order = (c: ICollectionSummary) => (c.active ? '0' : `1${c.startsOn ?? '9'}`);
    const day = (await this.db.execute<{ day: string | null }>(sql`select max(day)::text as day from gold_chain_prices`))[0]?.day;
    return {
      day: day ?? undefined,
      items: items
        .map((item, i) => ({ item, i }))
        .sort((a, b) => order(a.item).localeCompare(order(b.item)) || a.i - b.i)
        .map(({ item }) => item),
    };
  }

  private async summary(definition: ICollectionDefinition, today: string, withOverrides: boolean): Promise<ICollectionSummary> {
    const { active, next } = seasonOf(definition.seasons, today);
    const window = active ?? next;
    const [first, minPrice] = await Promise.all([
      this.landing.cachedProducts({ collection: definition.slug, page: 0, pageSize: COLLECTION_PREVIEW_IMAGES }),
      this.minPrice(definition, withOverrides),
    ]);
    return {
      slug: definition.slug,
      name: definition.name,
      tagline: definition.tagline,
      description: definition.description,
      active: Boolean(active),
      startsOn: window?.from,
      endsOn: window?.to,
      season: window?.name,
      header: definition.header,
      total: first.total,
      minPrice,
      previewImages: first.items.map((p) => p.imageUrl).filter((u): u is string => Boolean(u)),
    };
  }

  /** the lowest confirmed first-class price today among the collection's
   *  public products (released, photo, enabled chain) */
  private async minPrice(definition: ICollectionDefinition, withOverrides: boolean): Promise<number | undefined> {
    const [row] = await this.db.execute<{ p: string | null }>(sql`
      select min(gcp.price)::text as p
      from gold_chain_prices gcp
      join chains ch on ch.id = gcp.chain_id and ch.enabled
      join gold_products g on g.id = gcp.gold_product_id and g.status = 'released' and g.image_url is not null
      left join unconfirmed_prices u on u.day = gcp.day and u.chain_id = gcp.chain_id and u.gold_product_id = gcp.gold_product_id
      where gcp.day = (select max(day) from gold_chain_prices) and not gcp.second_class and not gcp.short_dated and not gcp.reduced and u.gold_product_id is null
        and g.id in ${collectionGoldIds(definition, withOverrides)}`);
    return row?.p ? Number(row.p) : undefined;
  }

  /** the collection's departments with today's public product counts, biggest first (the page's chips) */
  private async departments(definition: ICollectionDefinition): Promise<ICollectionPage['departments']> {
    const withOverrides = await this.landing.hasCollectionCorrections();
    const rows = await this.db.execute<{ id: string; name: string; name_en: string | null; name_sq: string | null; total: number }>(sql`
      with today as (
        select distinct gcp.gold_product_id as gid
        from gold_chain_prices gcp join chains ch on ch.id = gcp.chain_id and ch.enabled
        where gcp.day = (select max(day) from gold_chain_prices))
      select d.id, d.name, d.name_en, t.name as name_sq, count(*)::int as total
      from today
      join gold_products g on g.id = today.gid and g.status = 'released' and g.image_url is not null
      join categories c on c.id = g.category_id
      join categories d on d.id = coalesce(c.parent_id, c.id)
      left join category_translations t on t.category_id = d.id and t.locale = 'sq'
      where g.id in ${collectionGoldIds(definition, withOverrides)}
      group by d.id, d.name, d.name_en, t.name
      order by total desc, d.name`);
    return Array.from(rows).map((r) => ({ id: r.id, name: r.name, nameEn: r.name_en ?? undefined, nameSq: r.name_sq ?? undefined, total: r.total }));
  }
}
