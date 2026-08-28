import { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { drizzle, PostgresJsDatabase } from 'drizzle-orm/postgres-js';

import { IAppConfig } from '../../config/app-config.type.js';
import * as schema from './schema.js';

export type TDrizzleDB = PostgresJsDatabase<typeof schema>;

export const DrizzleProvider: Provider = {
  provide: 'DRIZZLE_DB',
  inject: [ConfigService],
  useFactory: (configService: ConfigService<IAppConfig, true>): TDrizzleDB => {
    const connectionString = configService.getOrThrow('DATABASE_URL', {
      infer: true,
    });
    return drizzle(connectionString, { schema });
  },
};
