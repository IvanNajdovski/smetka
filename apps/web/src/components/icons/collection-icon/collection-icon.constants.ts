import { CollectionSlugEnum } from '@smetka/shared-types';

/** each collection's line drawing (24×24, stroked): a sprig, a fish, a gift,
 *  a glass, an egg, a sweet, a jar */
export const COLLECTION_ICON_PATHS: Record<CollectionSlugEnum, string[]> = {
  [CollectionSlugEnum.Posno]: ['M5 19c0-8 6-14 15-14 0 9-6 15-14 15', 'M5 19 13 11'],
  [CollectionSlugEnum.FishFast]: ['M3 12c4-6 11-6 15 0-4 6-11 6-15 0Z', 'M18 12l3-3v6Z', 'M8 11h.01'],
  [CollectionSlugEnum.NewYear]: ['M3 8h18v4H3Z', 'M5 12v9h14v-9', 'M12 8v13', 'M12 8C10 4 6 4 6 7s6 1 6 1c2-4 6-4 6-1s-6 1-6 1'],
  [CollectionSlugEnum.Valentine]: ['M8 3h8l-1 7a3 3 0 0 1-6 0Z', 'M12 13v7', 'M8 21h8'],
  [CollectionSlugEnum.Easter]: ['M12 3c3.9 0 7 5 7 10a7 7 0 0 1-14 0c0-5 3.1-10 7-10Z', 'M6 13l3-2 3 2 3-2 3 2'],
  [CollectionSlugEnum.Halloween]: ['M8 9h8a3 3 0 0 1 0 6H8a3 3 0 0 1 0-6Z', 'M5 12 2 9v6Z', 'M19 12l3-3v6Z'],
  [CollectionSlugEnum.Preserves]: ['M7 7h10v13a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1Z', 'M6 4h12v3H6Z', 'M7 12h10'],
};
