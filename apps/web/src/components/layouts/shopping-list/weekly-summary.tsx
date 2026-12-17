import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { apiClient } from '@/api/api-client';
import { formatDenars } from '@/utils/helpers/price.helpers';

type Line = { id: string; qty: number };
type Summary = {
  weekly: boolean;
  current: number | null;
  previous: number | null;
  missing: number;
  prior_missing: number;
  lines: Line[];
  day: string;
};
const signature = (lines: Line[]) =>
  lines
    .map((l) => l.id + ':' + l.qty)
    .sort()
    .join(',');

export function WeeklySummary({ id, items }: { id: string; items: Line[] }) {
  const t = useTranslations('Savings');
  const locale = useLocale();
  const client = useQueryClient();
  const path = '/savings/lists/' + id;
  const basket = signature(items);
  const key = ['shopping-lists', 'weekly', id, basket];
  const query = useQuery({
    queryKey: key,
    queryFn: async () => {
      const result = await apiClient.get<Summary>(path);
      if (signature(result.lines) !== basket) throw new Error('Waiting for saved list');
      return result;
    },
    retry: 3,
    refetchInterval: 15 * 60 * 1000,
  });
  const toggle = useMutation({
    mutationFn: (weekly: boolean) => apiClient.patch(path, { weekly }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['shopping-lists', 'weekly', id] }),
  });
  const data = query.data;
  if (query.isError)
    return (
      <button type="button" onClick={() => void query.refetch()}>
        {t('retry')}
      </button>
    );
  if (!data) return null;
  const { current, previous } = data;
  const delta = current != null && previous != null ? Math.round((current - previous) * 100) / 100 : null;
  return (
    <section className="space-y-2 rounded-card border border-line bg-surface p-4 text-sm">
      <h3 className="font-semibold">
        {t('summary')} · {data.day}
      </h3>
      {delta == null ? (
        <p>{t('missing', { now: data.missing, before: data.prior_missing })}</p>
      ) : (
        <p className="tabular-nums">
          {formatDenars(previous!, locale)} → {formatDenars(current!, locale)} ·{' '}
          <strong>
            {delta === 0
              ? t('same')
              : t(delta < 0 ? 'less' : 'more', { amount: formatDenars(Math.abs(delta), locale) })}
          </strong>
        </p>
      )}
      <p className="text-xs text-slate">{t('basis')}</p>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={data.weekly}
          disabled={toggle.isPending}
          onChange={(e) => toggle.mutate(e.target.checked)}
        />
        {t('subscribe')}
      </label>
      {toggle.isError && <p role="alert">{t('error')}</p>}
    </section>
  );
}
