'use client';

import { useLocale, useTranslations } from 'next-intl';

import type { IOpenDayNote, IShopReason } from '@smetka/api-client';

import { formatDenars } from '@/utils/helpers/price.helpers';

interface IBudgetNoteProps {
  total: number;
  budget: number | null;
  /** products the total leaves out: no price on this trip */
  unpriced: number;
}

/** a total against the trip's budget: what's left (teal) or how much over (danger).
 *  With products unpriced, what's left isn't spare: it has to cover them */
export const BudgetNote = ({ total, budget, unpriced }: IBudgetNoteProps) => {
  const t = useTranslations('Shop');
  const locale = useLocale();
  if (!budget) return null;
  const diff = Math.round((budget - total) * 100) / 100;
  if (diff >= 0 && unpriced > 0)
    return <p className="text-xs text-slate">{t('budgetLeftPartial', { amount: formatDenars(diff, locale), count: unpriced })}</p>;
  return diff >= 0 ? (
    <p className="text-xs whitespace-nowrap text-teal">{t('budgetLeft', { amount: formatDenars(diff, locale) })}</p>
  ) : (
    <p className="text-xs font-medium whitespace-nowrap text-danger">{t('budgetOver', { amount: formatDenars(-diff, locale) })}</p>
  );
};

/** why the suggested trip is the one, in one line (`shopReason`); km by hand, no Intl */
export const ReasonNote = ({ reason }: { reason?: IShopReason }) => {
  const t = useTranslations('Shop');
  const locale = useLocale();
  if (!reason) return null;
  const km = (v: number) => {
    const r = String(Math.round(v * 10) / 10);
    return locale === 'en' ? r : r.replace('.', ',');
  };
  const text =
    reason.kind === 'split'
      ? [
          reason.adds ? t('reasonSplitMore', { count: reason.adds }) : t('reasonSplitSave', { amount: formatDenars(reason.saved ?? 0, locale) }),
          !reason.extraKm
            ? null
            : reason.extraKm > 0
              ? t('reasonKm', { km: km(reason.extraKm) })
              : t('reasonKmShorter', { km: km(-reason.extraKm) }),
        ]
          .filter(Boolean)
          .join(' · ')
      : t(reason.kind === 'preferred' ? 'reasonPreferred' : reason.kind === 'closest' ? 'reasonClosest' : reason.kind === 'openNow' ? 'reasonOpenNow' : reason.kind === 'complete' ? 'reasonComplete' : 'reasonFullest', { store: reason.shut ?? '' });
  return <p className="text-xs font-medium text-teal">{text}</p>;
};

/** the suggested store is closed now, or may be: said before anyone sets off */
export const ClosedNote = ({ note, name }: { note?: IOpenDayNote; name?: string }) => {
  const t = useTranslations('OpenDay');
  if (note?.tone !== 'warning') return null;
  return (
    <p className="text-xs text-amber">
      {name ? `${name}: ` : ''}
      {t(note.key, { time: note.time ?? '' })}
    </p>
  );
};
