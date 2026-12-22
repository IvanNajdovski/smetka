import type { shopOptions } from '@smetka/api-client';
import type { useTranslations } from 'use-intl';

import { formatDenars } from '@/utils/helpers/format.helpers';
import { localName } from '@/utils/helpers/locale-name.helpers';

/** the one line under the answer (docs/shopping-flow.md, section 2): the
 *  split it passed over, or one store back when the split is the answer;
 *  undefined when there's no other way worth naming */
export const alternativeText = (
  options: ReturnType<typeof shopOptions>,
  total: number,
  locale: string,
  t: ReturnType<typeof useTranslations<'Plan'>>,
) => {
  const { alternative, primary, addsProducts, single, mix } = options;
  if (!alternative || !primary) return undefined;
  const km = (v: number) => Math.abs(v).toLocaleString(locale, { maximumFractionDigits: 1 });
  const travel =
    alternative.extraKm === undefined
      ? t('altUnknown')
      : `${alternative.extraKm >= 0 ? t('altFarther', { km: km(alternative.extraKm) }) : t('altShorter', { km: km(alternative.extraKm) })}${
          alternative.method === 'straight' ? ` (${t('altStraight')})` : ''
        }`;
  const splitStore = alternative.plan.stores.find((st) => st.chain.id !== primary.chain.id)?.chain.name ?? '';
  const added = alternative.adds ?? [];
  return [
    alternative.kind === 'single'
      ? addsProducts && single
        ? t('altSingleFewer', { store: primary.chain.name, found: total - single.missing.length, total })
        : t('altSingle', { store: primary.chain.name, amount: formatDenars(mix?.saved ?? 0, locale) })
      : alternative.kind === 'more'
        ? added.length === 1
          ? t('altMoreOne', { store: splitStore, product: localName(locale, { mk: added[0].name, en: added[0].nameEn }) })
          : t('altMore', { store: splitStore, count: added.length })
        : t('altSave', { store: splitStore, amount: formatDenars(alternative.saved ?? 0, locale) }),
    travel,
  ].join(' · ');
};

/** the choice that takes the alternative: one store alone, or the split */
export const alternativeChoice = (options: ReturnType<typeof shopOptions>) =>
  options.alternative && options.primary
    ? options.alternative.kind === 'single'
      ? { id: options.primary.storeId, only: true }
      : { id: 'mix', only: false }
    : undefined;
