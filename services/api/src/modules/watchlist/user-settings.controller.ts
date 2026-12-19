import { BadRequestException, Body, Controller, Get, Inject, Patch, UseGuards } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { userSettingsPatchSchema, type TUserSettingsPatch } from '@smetka/validation';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { JwtAuthGuard, type IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';

@Controller('user-settings')
@UseGuards(JwtAuthGuard)
export class UserSettingsController {
  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  @Get()
  async get(@CurrentUser() user: IAuthenticatedUser) {
    const [row] = await this.db.execute(sql`
      select town, favorite_chain_ids as "favoriteChainIds" from user_settings where user_id=${user.sub}
    `);
    return row ?? { town: null, favoriteChainIds: [] };
  }

  @Patch()
  async update(
    @CurrentUser() user: IAuthenticatedUser,
    @Body(new ZodValidationPipe(userSettingsPatchSchema)) input: TUserSettingsPatch,
  ) {
    const ids = JSON.stringify(input.favoriteChainIds ?? []);
    const town = input.town ?? null;
    // Only replace submitted fields so a town change cannot overwrite favorites from another device.
    const [row] = await this.db.execute(sql`
      insert into user_settings(user_id,town,favorite_chain_ids)
      select ${user.sub},${town},${ids}::jsonb
      where (${town}::text is null or exists (select 1 from stores s join chains c on c.id=s.chain_id
        where c.enabled and trim(s.town)=${town}))
        and (select count(*) from chains where enabled and id in
          (select value::uuid from jsonb_array_elements_text(${ids}::jsonb)))=${input.favoriteChainIds?.length ?? 0}
      on conflict(user_id) do update set
        town=case when ${input.town !== undefined} then excluded.town else user_settings.town end,
        favorite_chain_ids=case when ${input.favoriteChainIds !== undefined} then excluded.favorite_chain_ids else user_settings.favorite_chain_ids end
      returning town, favorite_chain_ids as "favoriteChainIds"
    `);
    if (!row) throw new BadRequestException();
    return row;
  }
}
