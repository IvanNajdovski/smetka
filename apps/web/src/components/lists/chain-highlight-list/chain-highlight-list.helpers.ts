import { LandingHighlightKindEnum } from '@smetka/shared-types';
import type { ILandingHighlight } from '@smetka/shared-types';

import type { IHighlightText } from './chain-highlight-list.types';

const below = (index: number) => Math.round((1 - index) * 100);

/** a highlight in words; claims rank the hero's chains only, and say how many were compared */
export const highlightText = (h: ILandingHighlight): IHighlightText => {
  const department = h.departmentNameEn;
  switch (h.kind) {
    case LandingHighlightKindEnum.Cheapest:
      return {
        label: `Cheapest · ${department}`,
        value: `${below(h.value)}% below market`,
        detail: `${h.productsCompared} identical products, ${h.chainsRanked} chains compared`,
      };
    case LandingHighlightKindEnum.BelowMarket:
      return {
        label: `Below market · ${department}`,
        value: `${below(h.value)}% under the average`,
        detail: `${h.productsCompared} identical products compared`,
      };
    case LandingHighlightKindEnum.MostPromos:
      return {
        label: `Most promotions · ${department}`,
        value: `${h.value} products on offer`,
        detail: `more than any of the other ${h.chainsRanked - 1} chains`,
      };
    case LandingHighlightKindEnum.TopDiscount:
      return {
        label: `Deepest discounts · ${department}`,
        value: `Up to ${h.value}% off`,
        detail: 'on products sold at several chains',
      };
    case LandingHighlightKindEnum.MostChoice:
      return {
        label: `Widest choice · ${department}`,
        value: `${h.value.toLocaleString('en')} products`,
        detail: `more than any of the other ${h.chainsRanked - 1} chains`,
      };
    case LandingHighlightKindEnum.CheapestOn:
      return {
        label: `Lowest price · ${department}`,
        value: `${h.value.toLocaleString('en')} products`,
        detail: 'cheaper here than at any other chain today',
      };
    case LandingHighlightKindEnum.OnlyHere:
      return {
        label: `Only here · ${department}`,
        value: `${h.value.toLocaleString('en')} products`,
        detail: 'no other chain lists them today',
      };
    case LandingHighlightKindEnum.Range:
      return {
        label: `Range · ${department}`,
        value: `${h.value.toLocaleString('en')} products`,
        detail: 'on its price list today',
      };
  }
};
