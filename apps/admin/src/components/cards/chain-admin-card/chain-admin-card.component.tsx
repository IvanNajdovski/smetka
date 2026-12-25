'use client';

import { useRef, useState } from 'react';

import Link from 'next/link';

import {
  useQueueChainIngestMutation,
  useStopChainIngestMutation,
  useUpdateChainMutation,
  useUploadChainLogoMutation,
} from '@/api/queries/admin/admin.queries';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ListAgeWarning } from '@/components/indicators/list-age-warning/list-age-warning.component';
import { FilterChip, FormBanner } from '@smetka/ui';
import { IngestJobEnum, PipelineRunStatusEnum } from '@smetka/shared-types';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';
import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';
import { DAY_STATE_STYLES } from '@/components/lists/runs-day-board/runs-day-board.constants';
import { ingestSummary } from '@/components/lists/runs-day-board/runs-day-board.helpers';

import type { IChainAdminCardProps } from './chain-admin-card.types';

// a paid place takes it from the chain holding it (the API frees it)
const HERO_PLACES = [1, 2, 3, null] as const;

// same compact "current thumbnail + change" control as BrandAdminCard's
// own AssetPicker — kept as a separate inline copy rather than a shared
// component, same reasoning the backend's two upload controllers already
// document (different service/uploads dir each).
const AssetPicker = ({
  label,
  url,
  entityName,
  onUpload,
  uploading,
}: {
  label: string;
  url: string | undefined;
  entityName: string;
  onUpload: (file: File) => void;
  uploading: boolean;
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    onUpload(file);
    e.target.value = '';
  };

  return (
    <div className="flex items-center gap-2">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-md border border-line bg-background">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- external/uploaded URLs, not a static asset
          <img src={resolveThumbUrl(url)} alt={`${entityName} ${label}`} className="h-full w-full object-contain" />
        ) : (
          <span aria-hidden className="text-xs text-slate/50">–</span>
        )}
      </div>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/avif,image/jxl,.jxl,image/svg+xml"
        className="hidden"
        onChange={handleFileChange}
      />
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        disabled={uploading}
        className="text-xs font-medium text-teal hover:underline disabled:opacity-50"
      >
        {uploading ? 'Uploading…' : url ? `Change ${label}` : `Add ${label}`}
      </button>
    </div>
  );
};

// one chain as a self-contained card in the Chains page's grid — logo
// avatar + name/slug up top, editable website, compact logo
// picker, and the enabled toggle that actually distinguishes this page:
// whether this chain's data should be surfaced anywhere in the app. See
// the schema's own comment on `chains.enabled` — this flag doesn't itself
// stop services/ingest from archiving/parsing this chain, it's purely a
// display gate for downstream consumers to check.
export const ChainAdminCard = ({ chain, today }: IChainAdminCardProps) => {
  const [websiteUrl, setWebsiteUrl] = useState(chain.websiteUrl ?? '');

  const updateMutation = useUpdateChainMutation();
  const uploadLogoMutation = useUploadChainLogoMutation();
  const ingestMutation = useQueueChainIngestMutation();
  const stopMutation = useStopChainIngestMutation();
  // a run is working on it or waiting to: Stop ingest instead of Ingest now
  const active = today?.activeRun;

  const error = updateMutation.error ?? uploadLogoMutation.error;
  const isDirty = websiteUrl !== (chain.websiteUrl ?? '');

  const handleSaveWebsite = () => {
    updateMutation.mutate({ chainId: chain.id, body: { websiteUrl: websiteUrl.trim() || null } });
  };

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
      <div className="flex items-start gap-2.5">
        <div
          className={`flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line ${logoPlateClass(chain.logoOnDark)} ${
            chain.enabled ? '' : 'opacity-50 grayscale'
          }`}
        >
          {chain.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- external/uploaded URL
            <img src={resolveThumbUrl(chain.logoUrl)} alt={chain.name} className="h-full w-full object-contain" />
          ) : (
            <span className="text-sm font-semibold text-ink-2/40">{chain.name.charAt(0)}</span>
          )}
        </div>
        <div className="min-w-0 flex-1 pt-0.5">
          <div className="flex items-center gap-2">
            <span className="truncate font-medium text-foreground">{chain.name}</span>
            {!chain.enabled ? (
              <span className="shrink-0 rounded-chip bg-ink-2/10 px-2 py-0.5 text-[11px] text-slate">Hidden</span>
            ) : null}
          </div>
          <div className="text-xs text-slate">{chain.slug}</div>
          {today?.listWarning ? <div className="mt-1"><ListAgeWarning warning={today.listWarning} /></div> : null}
        </div>
        <Link
          href={`/chains/${chain.slug}`}
          className="ml-auto shrink-0 rounded-lg border border-line px-2.5 py-1 text-xs text-foreground hover:border-ink-2/40"
        >
          Stores & hours →
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="url"
          aria-label={`${chain.name} website`}
          value={websiteUrl}
          onChange={(e) => setWebsiteUrl(e.target.value)}
          placeholder="https://chain-website.com"
          className="w-full min-w-0 flex-1 rounded-lg border border-line bg-background px-2.5 py-1.5 text-xs text-foreground outline-none transition-colors placeholder:text-slate/60 focus:border-teal focus:ring-2 focus:ring-teal/20"
        />
        {isDirty ? (
          <ActionButton variant="primary" size="sm" onClick={handleSaveWebsite} loading={updateMutation.isPending}>
            Save
          </ActionButton>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <AssetPicker
          label="logo"
          url={chain.logoUrl}
          entityName={chain.name}
          uploading={uploadLogoMutation.isPending}
          onUpload={(file) => uploadLogoMutation.mutate({ chainId: chain.id, file })}
        />
      </div>

      <div className="flex flex-col gap-2 border-t border-line pt-3">
        <div className="text-xs font-medium text-ink-2">Home hero place (paid, labelled “Promoted”)</div>
        <div className="flex flex-wrap items-center gap-1.5">
          {HERO_PLACES.map((place) => (
            <FilterChip
              key={place ?? 'none'}
              label={place ? `#${place}` : 'None'}
              checked={(chain.heroPosition ?? null) === place}
              onChange={() => updateMutation.mutate({ chainId: chain.id, body: { heroPosition: place } })}
            />
          ))}
        </div>
        <label className="flex items-center gap-2 text-xs text-ink-2">
          <input
            type="color"
            aria-label={`${chain.name} colour`}
            key={chain.brandColor ?? 'none'}
            defaultValue={chain.brandColor ?? '#0f766e'}
            // saved when the picker closes, not on every drag step
            onBlur={(e) => {
              if (e.target.value !== chain.brandColor) updateMutation.mutate({ chainId: chain.id, body: { brandColor: e.target.value } });
            }}
            className="h-6 w-10 cursor-pointer rounded-control border border-line bg-background"
          />
          Slide colour {chain.brandColor ? <span className="text-slate">{chain.brandColor}</span> : <span className="text-slate">(theme teal)</span>}
        </label>
      </div>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        <FilterChip
          label={chain.enabled ? 'Shown in the app' : 'Hidden from the app'}
          checked={chain.enabled}
          onChange={(enabled) => updateMutation.mutate({ chainId: chain.id, body: { enabled } })}
        />
        {active ? (
          // a whole 11:00 run or poll stops with it, if that is what is working on it
          <span
            title={
              active.job === IngestJobEnum.Manual
                ? 'Stop this Ingest now'
                : 'Stops the whole run working on it; its other chains come with the next poll or an Ingest now'
            }
          >
            <ActionButton
              variant="reject"
              size="sm"
              onClick={() => stopMutation.mutate(chain.id)}
              loading={stopMutation.isPending}
              disabled={active.status === PipelineRunStatusEnum.Stopping}
            >
              {active.status === PipelineRunStatusEnum.Stopping ? 'Stopping…' : 'Stop ingest'}
            </ActionButton>
          </span>
        ) : (
          // download + parse today's lists now (silver and gold follow at night)
          <ActionButton variant="primary" size="sm" onClick={() => ingestMutation.mutate(chain.id)} loading={ingestMutation.isPending}>
            Ingest now
          </ActionButton>
        )}
      </div>
      {today ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate">
          <span className="font-medium text-ink-2">Today</span>
          <span
            title={DAY_STATE_STYLES[today.state].hint}
            className={`inline-flex cursor-help whitespace-nowrap rounded-chip border px-2 py-0.5 font-medium ${DAY_STATE_STYLES[today.state].className}`}
          >
            {DAY_STATE_STYLES[today.state].label}
          </span>
          <Link href={`/runs?chain=${chain.slug}`} className="hover:text-teal hover:underline">
            {ingestSummary(today)}
          </Link>
          {today.error ? <div className="w-full break-words text-danger">{today.error}</div> : null}
        </div>
      ) : null}
      {stopMutation.error ? (
        <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(stopMutation.error, 'Could not stop the ingest.')}</FormBanner>
      ) : null}
      {ingestMutation.error ? (
        <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(ingestMutation.error, 'Could not queue the ingest.')}</FormBanner>
      ) : null}

      {error ? <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(error, 'Something went wrong — try again.')}</FormBanner> : null}
    </div>
  );
};
