'use client';

import { useState } from 'react';

import type { TStoreBusinessStatus } from '@smetka/shared-types';
import { FormBanner } from '@smetka/ui';

import { useSetStoreMallMutation, useSetStoreStatusMutation } from '@/api/queries/admin/admin-data.queries';
import { StoreHoursCard } from '@/components/cards/store-hours-card/store-hours-card.component';
import { StoreLocationForm } from '@/components/forms/store-location-form/store-location-form.component';
import { mapsUrl } from '@/components/cards/store-hours-card/store-hours-card.helpers';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import { OPEN_STATE_STYLES, SOURCE_LABELS, STATUS_OPTIONS } from './chain-store-card.constants';
import { effectiveWeek, openState, weekSummary } from './chain-store-card.helpers';
import type { IChainStoreCardProps } from './chain-store-card.types';

// One store on its chain's page: a dot for open / closed right now (Skopje
// time; each day from your hours, else the chain's, else Google's), the week
// the site shows with where it comes from, the status (a person's choice sticks: the
// Google scripts leave it alone) and "Edit hours", which opens the To review
// card with every source side by side; "Location" moves the pin (paste
// Google Maps' coordinates or a place link) and fixes the street.
export const ChainStoreCard = ({ store }: IChainStoreCardProps) => {
  const statusMutation = useSetStoreStatusMutation();
  const mallMutation = useSetStoreMallMutation();
  const [editing, setEditing] = useState<'hours' | 'location' | undefined>();
  const [now] = useState(() => new Date());

  const { state, note } = openState(store, now);
  const style = OPEN_STATE_STYLES[state];
  const week = effectiveWeek(store);
  const summary = weekSummary(week.days);

  return (
    <div className="rounded-lg border border-line bg-surface p-3 text-sm">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-medium text-foreground">{store.name}</span>
            <span className="text-xs text-slate">
              {[store.address !== store.name ? store.address : undefined, store.town].filter(Boolean).join(', ')}
            </span>
            <a
              href={mapsUrl(store)}
              target="_blank"
              rel="noreferrer"
              className="text-xs text-teal underline-offset-2 hover:underline"
            >
              Maps ↗
            </a>
          </div>
          <div className={`mt-1 flex items-center gap-1.5 text-xs ${style.text}`}>
            <span className={`inline-block h-2.5 w-2.5 rounded-full ${style.dot}`} aria-hidden />
            <span className="font-medium">{style.label}</span>
            {note ? <span className="text-slate">· {note}</span> : null}
          </div>
          <p className="mt-1 text-xs text-ink-2">
            {summary || <span className="text-slate">No hours yet</span>}
            {week.sources.length ? (
              <span className="text-slate"> · {week.sources.map((s) => SOURCE_LABELS[s]).join(' + ')}</span>
            ) : null}
            {store.reason === 'differ' ? <span className="text-amber"> · chain and Google differ</span> : null}
            {store.lat === undefined ? (
              <span className="text-amber"> · no pin</span>
            ) : store.geocodeConfidence !== undefined && store.geocodeConfidence < 0.9 ? (
              <span className="text-amber"> · approximate pin</span>
            ) : null}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label
            className="flex items-center gap-1.5 text-xs text-foreground"
            title="Mall stores open on Sundays and holidays; others are taken as closed, unless their hours say otherwise"
          >
            <input
              type="checkbox"
              checked={store.inMall}
              disabled={mallMutation.isPending}
              onChange={(e) => mallMutation.mutate({ storeId: store.storeId, body: { inMall: e.target.checked } })}
            />
            In a mall
          </label>
          <select
            aria-label={`${store.name} status`}
            value={store.businessStatus ?? ''}
            onChange={(e) =>
              statusMutation.mutate({ storeId: store.storeId, body: { businessStatus: e.target.value as TStoreBusinessStatus } })
            }
            disabled={statusMutation.isPending}
            className="rounded-lg border border-line bg-surface px-2 py-1 text-xs text-foreground"
          >
            {store.businessStatus ? null : <option value="">Status unknown</option>}
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          {store.businessStatusManual ? <span className="text-xs text-slate" title="Set by you; Google won’t change it">✎</span> : null}
          {(['hours', 'location'] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={() => setEditing((v) => (v === kind ? undefined : kind))}
              aria-pressed={editing === kind}
              className={`rounded-lg border px-2.5 py-1 text-xs hover:border-ink-2/40 ${
                editing === kind ? 'border-foreground text-foreground' : 'border-line text-foreground'
              }`}
            >
              {kind === 'hours' ? 'Edit hours' : 'Location'}
            </button>
          ))}
        </div>
      </div>
      {mallMutation.error ? (
        <div className="mt-2">
          <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(mallMutation.error, 'Couldn’t save the mall setting.')}</FormBanner>
        </div>
      ) : null}
      {statusMutation.error ? (
        <div className="mt-2">
          <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(statusMutation.error, 'Couldn’t save the status.')}</FormBanner>
        </div>
      ) : null}
      {editing === 'hours' ? (
        <div className="mt-3">
          <StoreHoursCard item={store} onResolved={() => setEditing(undefined)} />
        </div>
      ) : editing === 'location' ? (
        <div className="mt-3">
          <StoreLocationForm store={store} onDone={() => setEditing(undefined)} />
        </div>
      ) : null}
    </div>
  );
};
