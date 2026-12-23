'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { accents, icons, listIcon, listAccent, templates } from '@smetka/api-client';
import type { IListPreferences } from '@smetka/shared-types';
import { useChainDirectoryQuery } from '@/api/queries/landing/landing.queries';
import { ScrollRow } from '@/components/carousels/scroll-row/scroll-row.component';
import { ChainMark } from '@/components/indicators/chain-mark/chain-mark.component';
import { Link } from '@/i18n/navigation';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';

export function ListIcon({ list }: { list: IListPreferences }) {
  return (
    <span
      aria-hidden
      className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-lg"
      style={{ backgroundColor: listAccent(list) + '25' }}
    >
      {listIcon(list)}
    </span>
  );
}

/** the market a list is meant for, when one is picked */
export function ListMarket({ list }: { list: IListPreferences }) {
  const { data } = useChainDirectoryQuery();
  const chain = data?.chains.find((row) => row.chain.id === list.preferredChainId)?.chain;

  return chain ? (
    <span className="flex min-w-0 items-center gap-1.5">
      <ChainMark {...chain} />
      <span className="truncate">{chain.name}</span>
    </span>
  ) : null;
}

export function ListLabel({ list }: { list: IListPreferences }) {
  const t = useTranslations('Organizer');

  return (
    <span className="flex items-center gap-1.5 text-xs text-slate">
      <ListIcon list={list} />
      {list.pinned ? '★ ' : ''}
      {list.archived ? t('archived') : null}
      <ListMarket list={list} />
    </span>
  );
}

export function ListRail() {
  const t = useTranslations('ListBook');
  const { lists, currentListId } = useShoppingList();
  return (
    <nav aria-label={t('title')} className="my-4">
      <ScrollRow label={t('title')} currentPath={currentListId} fadeClass="from-background">
        <li className="flex shrink-0">
          <Link
            href="/lists"
            className="flex items-center rounded-card border border-dashed border-teal px-3 text-sm font-semibold text-teal hover:bg-teal-soft"
          >
            {t('title')} ↗
          </Link>
        </li>
        {lists
          .filter((l) => !l.archived || l.id === currentListId)
          .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
          .map((list) => (
            <li key={list.id} className="flex shrink-0">
              <Link
                href={'/list/' + list.id}
                aria-current={list.id === currentListId ? 'page' : undefined}
                className={
                  'flex w-48 flex-col justify-between gap-1 rounded-card border p-3 hover:border-teal ' +
                  (list.id === currentListId ? 'border-teal bg-teal-soft' : 'border-line bg-surface')
                }
              >
                <span className="truncate text-sm font-semibold text-foreground">
                  {list.id === currentListId ? '✓ ' : ''}
                  {list.name}
                </span>
                <ListLabel list={list} />
                <span className="text-xs text-slate">
                  {t('left', { count: list.items.filter((i) => !i.checked).length })}
                </span>
              </Link>
            </li>
          ))}
      </ScrollRow>
    </nav>
  );
}

export function ListSettings({
  value,
  onChange,
  requireMarket,
  onTemplate,
  isTrip,
}: {
  isTrip?: boolean;
  requireMarket?: boolean;
  onTemplate?: (name: string) => void;
  value: IListPreferences;
  onChange: (next: IListPreferences, storeName?: string) => void;
}) {
  const t = useTranslations('ListBook');
  const o = useTranslations('Organizer');
  const [expanded, setExpanded] = useState(false);
  const [example, setExample] = useState<(typeof templates)[number][1]>();
  const { data } = useChainDirectoryQuery();
  return (
    <div className="space-y-4">
      {onTemplate && (
        <section>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">{o('templates')}</h3>
            <button
              type="button"
              aria-expanded={expanded}
              className="shrink-0 py-1 text-sm font-medium text-teal"
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? o('less') : o('all') + ' (' + templates.length + ')'} {expanded ? '−' : '+'}
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {templates.map(([icon, key], i) =>
              !expanded && i > 4 && key !== 'pets' && key !== example ? null : (
                <button
                  key={key}
                  type="button"
                  aria-pressed={example === key}
                  className="flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl border border-line px-1 py-2 text-xs font-medium hover:bg-background aria-pressed:border-teal aria-pressed:bg-teal-soft sm:text-sm"
                  onClick={() => {
                    setExample(key);
                    onTemplate(key === 'custom' ? '' : o(key));
                    onChange({ ...value, icon, forKids: false, accent: accents[i % accents.length] });
                  }}
                >
                  <span className="text-xl">{icon}</span>
                  {o(key)}
                </button>
              ),
            )}
          </div>
          {example && example !== 'custom' && (
            <p className="mt-2 rounded-xl bg-teal-soft px-3 py-2 text-sm text-foreground">
              {o('suggested')} · {o(`ideas.${example}`)}
            </p>
          )}
        </section>
      )}
      <details className="group rounded-xl border border-line px-3">
        <summary className="flex cursor-pointer list-none items-center gap-2 py-3 text-sm font-semibold">
          {o('appearance')}
          <span className="ml-auto size-5 rounded-full" style={{ backgroundColor: listAccent(value) }} />
          <span className="group-open:rotate-180">⌄</span>
        </summary>
        <div className="space-y-3 border-t border-line py-3">
          <label className="flex items-center justify-between text-sm">
            {o('icon')}
            <input
              maxLength={32}
              className="w-24 rounded-xl border border-line bg-background p-2 text-center"
              value={value.icon ?? ''}
              onChange={(e) => onChange({ ...value, icon: e.target.value, forKids: false })}
            />
          </label>
          <div className="flex flex-wrap gap-1">
            {icons.map((icon) => (
              <button
                key={icon}
                type="button"
                aria-pressed={icon === value.icon}
                className="size-10 rounded-card text-lg hover:bg-background aria-pressed:bg-teal-soft aria-pressed:ring-1 aria-pressed:ring-teal"
                onClick={() => onChange({ ...value, icon, forKids: false })}
              >
                {icon}
              </button>
            ))}
          </div>
          <p className="text-sm">{o('color')}</p>
          <div className="flex flex-wrap gap-2">
            {accents.map((accent) => (
              <button
                key={accent}
                aria-label={o('color') + ' ' + accent}
                type="button"
                aria-pressed={accent === listAccent(value)}
                className="size-7 rounded-full font-bold text-white"
                style={{ backgroundColor: accent }}
                onClick={() => onChange({ ...value, accent })}
              >
                {listAccent(value) === accent ? '✓' : ''}
              </button>
            ))}
          </div>
        </div>
      </details>
      {/* the budget is set per trip, on /shop */}
      <label className="block text-sm font-medium">
        {t('market')}
        <select
          className="mt-2 block h-12 w-full rounded-xl border border-line bg-surface p-3 text-foreground"
          value={value.preferredChainId ?? ''}
          onChange={(e) =>
            onChange({ ...value, preferredChainId: e.target.value || null }, e.target.selectedOptions[0]?.text)
          }
        >
          <option disabled={requireMarket} value="">
            {t(requireMarket ? 'choose' : 'any')}
          </option>
          {value.preferredChainId && !data?.chains.some((r) => r.chain.id === value.preferredChainId) && (
            <option value={value.preferredChainId}>{t('market')}</option>
          )}
          {data?.chains.map(({ chain }) => (
            <option key={chain.id} value={chain.id}>
              {chain.name}
            </option>
          ))}
        </select>
      </label>
      <p className="text-xs text-slate">{t('hint')}</p>
      <div className="flex flex-wrap gap-4">
        {(['pinned', 'archived'] as const)
          .filter((key) => (!isTrip && !onTemplate) || key !== 'archived')
          .map((key) => (
            <label key={key} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-5 accent-teal"
                checked={!!value[key]}
                onChange={(e) => onChange({ ...value, [key]: e.target.checked })}
              />
              {o(key)}
            </label>
          ))}
      </div>
    </div>
  );
}
