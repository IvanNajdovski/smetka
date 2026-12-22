import { BadRequestException, Body, Controller, Get, Inject, Patch, UseGuards } from '@nestjs/common';
import { sql, type SQL } from 'drizzle-orm';
import { userSettingsPatchSchema, type TUserSettingsPatch } from '@smetka/validation';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { JwtAuthGuard, type IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';

/**
 * The enabled chains of a jsonb id list, in their order, without repeats. A favourite whose chain was
 * disabled later (or an old id imported from the phone) is dropped, never a reason to refuse the save.
 */
const enabledChains = (ids: SQL) => sql`
  coalesce((select jsonb_agg(w.id::text order by w.ord) from (
    select value::uuid as id, min(ord) as ord from jsonb_array_elements_text(${ids}) with ordinality t(value, ord)
    group by 1
  ) w join chains c on c.id = w.id and c.enabled), '[]'::jsonb)`;

@Controller('user-settings')
@UseGuards(JwtAuthGuard)
export class UserSettingsController {
  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  @Get()
  async get(@CurrentUser() user: IAuthenticatedUser) {
    const [row] = await this.db.execute(sql`
      select town, ${enabledChains(sql`favorite_chain_ids`)} as "favoriteChainIds", shop_prefs as shop
      from user_settings where user_id=${user.sub}
    `);
    return row ?? { town: null, favoriteChainIds: [], shop: {} };
  }

  @Patch()
  async update(
    @CurrentUser() user: IAuthenticatedUser,
    @Body(new ZodValidationPipe(userSettingsPatchSchema)) input: TUserSettingsPatch,
  ) {
    const ids = JSON.stringify(input.favoriteChainIds ?? []);
    const shop = JSON.stringify(input.shop ?? {});
    const town = input.town ?? null;
    // Only replace submitted fields so a town change cannot overwrite favorites from another device.
    // A town must have a store of an enabled chain; unknown favourites are dropped, not refused.
    const [row] = await this.db.execute(sql`
      with saved as (
        insert into user_settings(user_id,town,favorite_chain_ids,shop_prefs)
        select ${user.sub},${town},${enabledChains(sql`${ids}::jsonb`)},${shop}::jsonb
        where ${town}::text is null or exists (select 1 from stores s join chains c on c.id=s.chain_id
          where c.enabled and trim(s.town)=${town})
        on conflict(user_id) do update set
          town=case when ${input.town !== undefined} then excluded.town else user_settings.town end,
          favorite_chain_ids=case when ${input.favoriteChainIds !== undefined} then excluded.favorite_chain_ids
            else user_settings.favorite_chain_ids end,
          shop_prefs=case when ${input.shop !== undefined} then excluded.shop_prefs else user_settings.shop_prefs end
        returning town, favorite_chain_ids, shop_prefs
      )
      select town, ${enabledChains(sql`favorite_chain_ids`)} as "favoriteChainIds", shop_prefs as shop from saved
    `);
    if (!row) throw new BadRequestException();
    return row;
  }
}
