import { PushItemKindEnum } from '@smetka/shared-types';
import type { IPushNotificationItem } from '@smetka/shared-types';

import { PUSH_TEXTS } from './push.constants.js';
import type { TPushLocale } from './push.constants.js';

/** one reason to notify a user, as the sender's query finds it */
export interface IPushCandidate {
  userId: string;
  kind: PushItemKindEnum;
  goldProductId: string;
  name: string;
  nameEn?: string | null;
  chainId: string;
  chainName: string;
  price: number;
  previousPrice?: number | null;
  regularPrice?: number | null;
}

export interface IComposedPush {
  title: string;
  body: string;
  /** where a tap goes in the app (an expo-router path) */
  url: string;
  items: IPushNotificationItem[];
}

const discountPct = (c: IPushCandidate) =>
  c.regularPrice ? Math.round((1 - c.price / c.regularPrice) * 100) : 0;
const dropPct = (c: IPushCandidate) =>
  c.previousPrice ? Math.round((1 - c.price / c.previousPrice) * 100) : 0;
/** how much a candidate is worth telling: the deeper cut first */
const weight = (c: IPushCandidate) => (c.kind === PushItemKindEnum.Cheaper ? dropPct(c) : discountPct(c));

/** the app's name rule (sq falls back to en, then mk) */
export const pushName = (c: IPushCandidate, locale: TPushLocale): string =>
  locale === 'mk' ? c.name : (c.nameEn ?? c.name);

/**
 * One user's candidates -> what goes in their notification: one entry per
 * product (its best reason), the deepest cut first. A followed product's own
 * news beats it being on the list.
 */
export const pickPushItems = (candidates: IPushCandidate[]): IPushCandidate[] => {
  const byProduct = new Map<string, IPushCandidate>();
  for (const c of candidates) {
    const held = byProduct.get(c.goldProductId);
    const better =
      !held ||
      (held.kind === PushItemKindEnum.ListPromotion && c.kind !== PushItemKindEnum.ListPromotion) ||
      ((held.kind === PushItemKindEnum.ListPromotion) === (c.kind === PushItemKindEnum.ListPromotion) &&
        weight(c) > weight(held));
    if (better) byProduct.set(c.goldProductId, c);
  }
  return [...byProduct.values()].sort((a, b) => weight(b) - weight(a));
};

/**
 * The day's one notification for a user: the best product named, the rest
 * counted. A tap opens that product when it's the only one, the list when
 * everything is from the list, else My products.
 */
export const composePush = (picked: IPushCandidate[], locale: TPushLocale): IComposedPush => {
  const text = PUSH_TEXTS[locale];
  const [first] = picked;
  const name = pushName(first, locale);
  const line =
    first.kind === PushItemKindEnum.Cheaper
      ? `${name} ${text.now} ${Math.round(first.price)} ${text.currency} ${text.at} ${first.chainName}`
      : `${name} −${discountPct(first)}% ${text.at} ${first.chainName}`;
  const url =
    picked.length === 1
      ? `/products/${first.goldProductId}`
      : picked.every((c) => c.kind === PushItemKindEnum.ListPromotion)
        ? '/list'
        : '/followed';
  return {
    title: text.title,
    body: (line + (picked.length > 1 ? text.more(picked.length - 1) : '')).slice(0, 500),
    url,
    items: picked.map((c) => ({
      goldProductId: c.goldProductId,
      chainId: c.chainId,
      kind: c.kind,
      price: c.price,
      ...(c.previousPrice != null ? { previousPrice: c.previousPrice } : {}),
      ...(c.regularPrice != null ? { regularPrice: c.regularPrice } : {}),
    })),
  };
};
