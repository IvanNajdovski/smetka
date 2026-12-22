import { Text } from 'react-native';
import type { IShopReason } from '@smetka/api-client';
import { useTranslations } from 'use-intl';

import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars } from '@/utils/helpers/format.helpers';

import type { IBudgetNoteProps } from './shop-recommendation-card.types';

/** "120 ден under budget" (teal) or "40 ден over budget" (danger); nothing without a budget */
export const BudgetNote = ({ total, budget }: IBudgetNoteProps) => {
  const t = useTranslations('Shop');
  const { locale } = useLocale();
  if (!budget) return null;
  const left = budget - total;
  return (
    <Text className={`text-sm font-medium ${left < 0 ? 'text-danger' : 'text-teal'}`}>
      {t(left < 0 ? 'budgetOver' : 'budgetLeft', { amount: formatDenars(Math.abs(left), locale) })}
    </Text>
  );
};

/** why the suggested trip is the one, in one line (`shopReason`); km by hand, no Intl */
export const ReasonNote = ({ reason }: { reason?: IShopReason }) => {
  const t = useTranslations('Shop');
  const { locale } = useLocale();
  if (!reason) return null;
  const km = (v: number) => {
    const r = String(Math.round(v * 10) / 10);
    return locale === 'en' ? r : r.replace('.', ',');
  };
  const text =
    reason.kind === 'split'
      ? [
          reason.adds
            ? t('reasonSplitMore', { count: reason.adds })
            : t('reasonSplitSave', { amount: formatDenars(reason.saved ?? 0, locale) }),
          !reason.extraKm
            ? null
            : reason.extraKm > 0
              ? t('reasonKm', { km: km(reason.extraKm) })
              : t('reasonKmShorter', { km: km(-reason.extraKm) }),
        ]
          .filter(Boolean)
          .join(' · ')
      : t(
          reason.kind === 'preferred'
            ? 'reasonPreferred'
            : reason.kind === 'closest'
              ? 'reasonClosest'
              : reason.kind === 'complete'
                ? 'reasonComplete'
                : 'reasonFullest',
        );
  return <Text className="text-sm font-medium text-teal">{text}</Text>;
};
