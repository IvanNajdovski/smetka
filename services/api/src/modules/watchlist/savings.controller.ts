import {
  Body,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { productAlertRuleSchema, weeklySavingsSchema } from '@smetka/validation';
import type { TProductAlertRuleInput, TWeeklySavingsInput } from '@smetka/validation';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { basketPrices } from './savings.js';

@Controller('savings')
@UseGuards(JwtAuthGuard)
export class SavingsController {
  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  @Get('rules')
  async rules(@CurrentUser() user: IAuthenticatedUser) {
    const rules = await this.db.execute(sql`
      select gold_product_id as id, alert_target as target, alert_chain as chain, alert_store as store, alert_weekly as weekly, availability_alert as availability
      from user_product_stats where user_id=${user.sub} and not muted and (alert_target is not null or availability_alert is not null)
    `);
    const chains = await this.db.execute(sql`
      select c.id,c.name,coalesce(jsonb_object_agg(b.town,b.total) filter (where b.town is not null),'{}') as towns
      from chains c left join (
        select chain_id,nullif(trim(town),'') as town,count(*)::int as total from stores
        where not locator_only and not excluded_from_comparison
          and coalesce(business_status,'') not in ('CLOSED_PERMANENTLY','CLOSED_TEMPORARILY')
        group by chain_id,nullif(trim(town),'')
      ) b on b.chain_id=c.id
      where c.enabled group by c.id,c.name order by c.name
    `);
    return { rules: [...rules], chains: [...chains] };
  }

  @Get('stores/:chain')
  async stores(@Param('chain', ParseUUIDPipe) chain: string) {
    const rows = await this.db.execute(sql`
      select s.id, nullif(trim(s.town),'') as town, concat_ws(' · ',s.town,s.name,nullif(s.address,s.name)) as name
      from stores s join chains c on c.id=s.chain_id and c.enabled
      where s.chain_id=${chain} and not s.locator_only and not s.excluded_from_comparison
        and coalesce(s.business_status,'') not in ('CLOSED_PERMANENTLY','CLOSED_TEMPORARILY')
      order by s.town,s.name,s.address
    `);
    return [...rows];
  }

  @Patch('rules/:id')
  async save(
    @CurrentUser() user: IAuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(productAlertRuleSchema)) body: TProductAlertRuleInput,
  ) {
    const chain = body.target === null ? null : body.chain;
    const store = chain ? (body.store ?? null) : null;
    const availability = body.availability;
    const encoded = availability ? JSON.stringify(availability) : null;
    const rows = await this.db.execute(sql`
      update user_product_stats set alert_target=${body.target}, alert_chain=${chain}, alert_store=${store},
        availability_alert=case when ${availability === undefined} then availability_alert else ${encoded}::jsonb end,
        alert_weekly=${body.target !== null && body.weekly}
      where user_id=${user.sub} and gold_product_id=${id} and not muted
        and (${chain}::uuid is null or exists(select 1 from chains where id=${chain} and enabled))
        and (${store}::uuid is null or exists(select 1 from stores where id=${store} and chain_id=${chain}
          and not locator_only and not excluded_from_comparison
          and coalesce(business_status,'') not in ('CLOSED_PERMANENTLY','CLOSED_TEMPORARILY')))
        and (${encoded}::jsonb is null or (
          exists(select 1 from chains where id=${availability?.chain ?? null} and enabled)
          and (select count(*) from stores s where s.chain_id=${availability?.chain ?? null}
            and s.id in (select value::uuid from jsonb_array_elements_text(${encoded}::jsonb->'stores'))
            and not s.locator_only and not s.excluded_from_comparison
            and coalesce(s.business_status,'') not in ('CLOSED_PERMANENTLY','CLOSED_TEMPORARILY')
          )=${availability?.stores.length ?? 0}
        ))
      returning gold_product_id
    `);
    if (!rows.length) throw new NotFoundException();
    return { ok: true };
  }

  @Get('lists/:id')
  async summary(@CurrentUser() user: IAuthenticatedUser, @Param('id', ParseUUIDPipe) listId: string) {
    // the latest day with prices, not the calendar day: today's prices only
    // land with the afternoon refresh, so until then every line was "missing"
    const [latest] = await this.db.execute<{ day: string | null }>(
      sql`select max(day)::text as day from gold_chain_prices`,
    );
    const day = latest?.day ?? new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Skopje' }).format(new Date());
    const [row] = await basketPrices(this.db, day, { userId: user.sub, listId });
    if (!row) throw new NotFoundException();
    const { weekly, current, previous, missing, prior_missing: priorMissing, lines } = row;
    return { day, weekly, current, previous, missing, priorMissing, lines: lines ?? [] };
  }

  @Patch('lists/:id')
  async subscribe(
    @CurrentUser() user: IAuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(weeklySavingsSchema)) body: TWeeklySavingsInput,
  ) {
    const rows = await this.db.execute(sql`
      update shopping_lists set weekly_savings=${body.weekly} where user_id=${user.sub} and id=${id} returning id
    `);
    if (!rows.length) throw new NotFoundException();
    return { weekly: body.weekly };
  }
}
