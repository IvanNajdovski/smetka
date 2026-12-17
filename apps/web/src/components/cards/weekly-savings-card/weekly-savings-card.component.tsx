'use client';

import { useLocale, useTranslations } from 'next-intl';

import { useSetWeeklySavingsMutation, useWeeklySavingsQuery } from '@/api/queries/savings/savings.queries';
import { AlertSwitch } from '@/components/inputs/alert-switch/alert-switch.component';
import { basketSignature } from '@/utils/helpers/basket.helpers';
import { formatDay } from '@/utils/helpers/date.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';

import type { IWeeklySavingsCardProps } from './weekly-savings-card.types';

// a saved list priced on the latest price day against a week before (the
// lowest price anywhere, every line), and the Monday alert's switch
export const WeeklySavingsCard = ({ listId, items }: IWeeklySavingsCardProps) => {
  const t = useTranslations('Savings');
  const locale = useLocale();
  const query = useWeeklySavingsQuery(listId, basketSignature(items));
  const toggle = useSetWeeklySavingsMutation(listId);

  const data = query.data;
  if (query.isError) {
    return (
      <button type="button" className="self-start py-1 text-sm font-medium text-teal hover:underline" onClick={() => void query.refetch()}>
        {t('retry')}
      </button>
    );
  }
  if (!data) return null;
  const { current, previous } = data;
  const delta = current != null && previous != null ? Math.round((current - previous) * 100) / 100 : null;

  return (
    <section className="space-y-2 rounded-card border border-line bg-surface p-4 text-sm">
      <h3 className="font-semibold">
        {t('summary')} · <time dateTime={data.day}>{formatDay(data.day, locale)}</time>
      </h3>
      {delta == null || current == null || previous == null ? (
        <p>{t('missing', { now: data.missing, before: data.priorMissing })}</p>
      ) : (
        <p className="tabular-nums">
          {formatDenars(previous, locale)} → {formatDenars(current, locale)} ·{' '}
          <strong>
            {delta === 0 ? t('same') : t(delta < 0 ? 'less' : 'more', { amount: formatDenars(Math.abs(delta), locale) })}
          </strong>
        </p>
      )}
      <p className="text-xs text-slate">{t('basis')}</p>
      <div className="flex items-center gap-3">
        <AlertSwitch label={t('subscribe')} checked={data.weekly} disabled={toggle.isPending} onChange={(value) => toggle.mutate(value)} />
        <span aria-hidden>{t('subscribe')}</span>
      </div>
      {toggle.isError ? <p role="alert" className="text-danger">{t('error')}</p> : null}
    </section>
  );
};
