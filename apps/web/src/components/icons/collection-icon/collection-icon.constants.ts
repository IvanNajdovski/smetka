import { CollectionSlugEnum } from '@smetka/shared-types';

/** each collection's line drawing (24×24, stroked): a sprig, a fish, a gift,
 *  a glass, an egg, a sweet, a jar, a flower, a crescent, a skewer, a sun,
 *  a lunchbox, a cup with steam */
export const COLLECTION_ICON_PATHS: Record<CollectionSlugEnum, string[]> = {
  [CollectionSlugEnum.Posno]: ['M5 19c0-8 6-14 15-14 0 9-6 15-14 15', 'M5 19 13 11'],
  [CollectionSlugEnum.FishFast]: ['M3 12c4-6 11-6 15 0-4 6-11 6-15 0Z', 'M18 12l3-3v6Z', 'M8 11h.01'],
  [CollectionSlugEnum.NewYear]: ['M3 8h18v4H3Z', 'M5 12v9h14v-9', 'M12 8v13', 'M12 8C10 4 6 4 6 7s6 1 6 1c2-4 6-4 6-1s-6 1-6 1'],
  [CollectionSlugEnum.Valentine]: ['M8 3h8l-1 7a3 3 0 0 1-6 0Z', 'M12 13v7', 'M8 21h8'],
  [CollectionSlugEnum.Easter]: ['M12 3c3.9 0 7 5 7 10a7 7 0 0 1-14 0c0-5 3.1-10 7-10Z', 'M6 13l3-2 3 2 3-2 3 2'],
  [CollectionSlugEnum.Halloween]: ['M8 9h8a3 3 0 0 1 0 6H8a3 3 0 0 1 0-6Z', 'M5 12 2 9v6Z', 'M19 12l3-3v6Z'],
  [CollectionSlugEnum.Preserves]: ['M7 7h10v13a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1Z', 'M6 4h12v3H6Z', 'M7 12h10'],
  [CollectionSlugEnum.WomensDay]: ['M12 7a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z', 'M12 7c0-3 4-3 3 0m-3 0c0-3-4-3-3 0m3 4c0 3 4 3 3 0m-3 0c0 3-4 3-3 0', 'M12 13v8', 'M12 18c-2-2-4-2-5-1'],
  [CollectionSlugEnum.Ramadan]: ['M15 4a8 8 0 1 0 5 13A7 7 0 0 1 15 4Z', 'M18 6l.5 1.5L20 8l-1.5.5L18 10l-.5-1.5L16 8l1.5-.5Z'],
  [CollectionSlugEnum.Barbecue]: ['M4 20 20 4', 'M8 13a2 2 0 1 1 3 3', 'M11 10a2 2 0 1 1 3 3', 'M14 7a2 2 0 1 1 3 3'],
  [CollectionSlugEnum.Summer]: ['M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z', 'M12 2v2', 'M12 20v2', 'M2 12h2', 'M20 12h2', 'M5 5l1.5 1.5', 'M17.5 17.5 19 19', 'M5 19l1.5-1.5', 'M17.5 6.5 19 5'],
  [CollectionSlugEnum.School]: ['M4 9h16v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1Z', 'M9 9V6a3 3 0 0 1 6 0v3', 'M4 13h16'],
  [CollectionSlugEnum.ColdSeason]: ['M5 10h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5Z', 'M16 12h1a2 2 0 0 1 0 4h-1', 'M8 3c-1 1 1 2 0 4', 'M12 3c-1 1 1 2 0 4'],
};
