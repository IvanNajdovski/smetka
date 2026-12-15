'use client';

import { useState } from 'react';

import { useSetStoreHoursMutation } from '@/api/queries/admin/admin.queries';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@smetka/ui';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import { STORE_HOURS_REASON_LABELS, WEEKDAYS } from './store-hours-card.constants';
import { dayText, differs, formFrom, formToDays, initialForm, mapsUrl, normalizeTime } from './store-hours-card.helpers';
import type { IDayForm, IStoreHoursCardProps, TWeekForm } from './store-hours-card.types';

const label = (day: number) => WEEKDAYS.find((w) => w.day === day)?.label ?? String(day);

const timeInput =
  'w-16 rounded border border-line bg-surface px-1.5 py-0.5 text-center font-mono text-xs text-foreground outline-none focus:border-teal';

// One store's opening hours: the chain's and Google's week side by side (days
// they disagree on in amber), and a week to fill in. It starts from your
// earlier entry, else the chain's, else Google's; the copy buttons swap it.
// A day left empty stays unknown; "Closed" marks it closed; "+ break" adds a
// second period. Save stores it as the store's own hours (source 'manual'),
// which the site prefers over the chain's and Google's.
export const StoreHoursCard = ({ item, onResolved }: IStoreHoursCardProps) => {
  const saveMutation = useSetStoreHoursMutation();
  const [form, setForm] = useState<TWeekForm>(() => initialForm(item));
  const [error, setError] = useState<string>();

  const setDay = (day: number, next: IDayForm) => setForm((f) => ({ ...f, [day]: next }));
  const setTime = (day: number, i: number, key: 'opens' | 'closes', value: string) => {
    const d = form[day];
    const periods = d.periods.length ? [...d.periods] : [{ opens: '', closes: '' }];
    periods[i] = { ...periods[i], [key]: value };
    setDay(day, { closed: false, periods });
  };
  const tidy = (day: number, i: number, key: 'opens' | 'closes') => {
    const v = form[day].periods[i]?.[key];
    const n = v ? normalizeTime(v) : undefined;
    if (n && n !== v) setTime(day, i, key, n);
  };
  const copyMonday = () =>
    setForm((f) => {
      const next = { ...f };
      for (const d of [2, 3, 4, 5, 6]) next[d] = { closed: f[1].closed, periods: f[1].periods.map((p) => ({ ...p })) };
      return next;
    });

  const save = () => {
    const { days, error: bad } = formToDays(form, label);
    setError(bad);
    if (!days) return;
    saveMutation.mutate({ storeId: item.storeId, body: { days } }, { onSuccess: () => onResolved(item.storeId) });
  };

  const maps = mapsUrl(item);

  return (
    <div className="rounded-lg border border-line bg-surface p-4 text-sm">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-mono text-xs uppercase text-slate">{item.chainSlug}</span>
        <span className="font-medium text-foreground">{item.name}</span>
        <span className="text-xs text-slate">
          {[item.address !== item.name ? item.address : undefined, item.town].filter(Boolean).join(', ')}
        </span>
        {maps ? (
          <a href={maps} target="_blank" rel="noreferrer" className="text-xs text-teal underline-offset-2 hover:underline">
            Google Maps ↗
          </a>
        ) : null}
      </div>
      <p className="mt-1 text-xs text-amber">
        {item.reason ? STORE_HOURS_REASON_LABELS[item.reason] : 'Chain and Google agree'}
        {item.businessStatus && item.businessStatus !== 'OPERATIONAL' ? ` · Google: ${item.businessStatus}` : ''}
      </p>

      <table className="mt-3 w-full max-w-3xl text-xs">
        <thead>
          <tr className="text-left text-slate">
            <th className="w-12 py-1 font-normal">Day</th>
            <th className="py-1 font-normal">Chain</th>
            <th className="py-1 font-normal">Google</th>
            <th className="py-1 font-normal">Yours</th>
          </tr>
        </thead>
        <tbody>
          {WEEKDAYS.map(({ day, label: dayLabel }) => {
            const d = form[day];
            const periods = d.periods.length ? d.periods : [{ opens: '', closes: '' }];
            const off = differs(item, day);
            return (
              <tr key={day} className={`border-t border-line align-top ${off ? 'bg-amber/10' : ''}`}>
                <td className="py-1.5 font-medium text-foreground">{dayLabel}</td>
                <td className={`py-1.5 ${off ? 'text-amber' : 'text-ink-2'}`}>{dayText(item.site, day)}</td>
                <td className={`py-1.5 ${off ? 'text-amber' : 'text-ink-2'}`}>{dayText(item.google, day)}</td>
                <td className="py-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1 text-slate">
                      <input
                        type="checkbox"
                        checked={d.closed}
                        onChange={(e) => setDay(day, { closed: e.target.checked, periods: e.target.checked ? [] : d.periods })}
                      />
                      Closed
                    </label>
                    {d.closed
                      ? null
                      : periods.map((p, i) => (
                          <span key={i} className="flex items-center gap-1">
                            <input
                              value={p.opens}
                              onChange={(e) => setTime(day, i, 'opens', e.target.value)}
                              onBlur={() => tidy(day, i, 'opens')}
                              placeholder="08:00"
                              aria-label={`${dayLabel} opens`}
                              className={timeInput}
                            />
                            <span className="text-slate">–</span>
                            <input
                              value={p.closes}
                              onChange={(e) => setTime(day, i, 'closes', e.target.value)}
                              onBlur={() => tidy(day, i, 'closes')}
                              placeholder="21:00"
                              aria-label={`${dayLabel} closes`}
                              className={timeInput}
                            />
                            {i === 1 ? (
                              <button
                                type="button"
                                className="text-slate hover:text-foreground"
                                aria-label={`Remove ${dayLabel}'s second period`}
                                onClick={() => setDay(day, { closed: false, periods: [d.periods[0]] })}
                              >
                                ×
                              </button>
                            ) : null}
                          </span>
                        ))}
                    {!d.closed && periods.length < 2 ? (
                      <button
                        type="button"
                        className="text-slate hover:text-foreground"
                        onClick={() => setDay(day, { closed: false, periods: [...periods, { opens: '', closes: '' }] })}
                      >
                        + break
                      </button>
                    ) : null}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {item.siteRaw || item.googleRaw ? (
        <p className="mt-2 max-w-3xl text-xs text-slate">
          {item.siteRaw ? `Chain: ${item.siteRaw}` : ''}
          {item.siteRaw && item.googleRaw ? ' · ' : ''}
          {item.googleRaw ? `Google: ${item.googleRaw}` : ''}
        </p>
      ) : null}

      {error || saveMutation.error ? (
        <div className="mt-3">
          <FormBanner tone="error">
            {error ?? ErrorHelpers.getApiErrorMessage(saveMutation.error, 'Something went wrong — try again.')}
          </FormBanner>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-3">
        <ActionButton variant="approve" onClick={save} loading={saveMutation.isPending}>
          Save hours
        </ActionButton>
        <ActionButton variant="neutral" onClick={copyMonday}>
          Monday to Tue–Sat
        </ActionButton>
        {item.site.length ? (
          <ActionButton variant="neutral" onClick={() => setForm(formFrom(item.site))}>
            Use the chain’s
          </ActionButton>
        ) : null}
        {item.google.length ? (
          <ActionButton variant="neutral" onClick={() => setForm(formFrom(item.google))}>
            Use Google’s
          </ActionButton>
        ) : null}
      </div>
    </div>
  );
};
