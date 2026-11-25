import { LandingHighlightKindEnum } from '@smetka/shared-types';
import type { ILandingHighlight } from '@smetka/shared-types';
import type { useTranslations } from 'next-intl';

import type { IHighlightText } from './chain-highlight-list.types';

const below = (index: number) => Math.round((1 - index) * 100);

/** a highlight in words; claims rank the hero's chains only, and say how
 *  many were compared. `t` is the Highlight namespace (plural rules there). */
export const highlightText = (
  h: ILandingHighlight,
  t: ReturnType<typeof useTranslations<'Highlight'>>,
  department: string,
): IHighlightText => {
  const v = { department, value: h.value, below: below(h.value), compared: h.productsCompared ?? 0, chains: h.chainsRanked, others: h.chainsRanked - 1 };
  const key = HIGHLIGHT_KEYS[h.kind];
  return {
    label: t(`${key}.label`, v),
    value: t(`${key}.value`, v),
    detail: t(`${key}.detail`, v),
  };
};

type THighlightKey = 'cheapest' | 'belowMarket' | 'mostPromos' | 'topDiscount' | 'mostChoice' | 'cheapestOn' | 'onlyHere' | 'range';

const HIGHLIGHT_KEYS: Record<LandingHighlightKindEnum, THighlightKey> = {
  [LandingHighlightKindEnum.Cheapest]: 'cheapest',
  [LandingHighlightKindEnum.BelowMarket]: 'belowMarket',
  [LandingHighlightKindEnum.MostPromos]: 'mostPromos',
  [LandingHighlightKindEnum.TopDiscount]: 'topDiscount',
  [LandingHighlightKindEnum.MostChoice]: 'mostChoice',
  [LandingHighlightKindEnum.CheapestOn]: 'cheapestOn',
  [LandingHighlightKindEnum.OnlyHere]: 'onlyHere',
  [LandingHighlightKindEnum.Range]: 'range',
};
