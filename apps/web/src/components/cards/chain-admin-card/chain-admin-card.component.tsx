'use client';

import { useRef, useState } from 'react';

import { useUpdateChainMutation, useUploadChainImageMutation, useUploadChainLogoMutation } from '@/api/queries/admin/admin.queries';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';

import type { IChainAdminCardProps } from './chain-admin-card.types';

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
    <div className="flex items-center gap-1.5">
      <div className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded border border-ink-2/10 bg-background">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- external/uploaded URLs, not a static asset
          <img src={resolveAssetUrl(url)} alt={`${entityName} ${label}`} className="h-full w-full object-contain" />
        ) : null}
      </div>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="hidden"
        onChange={handleFileChange}
      />
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        disabled={uploading}
        className="text-[11px] text-teal hover:underline disabled:opacity-50"
      >
        {uploading ? 'Uploading…' : url ? `Change ${label}` : `Add ${label}`}
      </button>
    </div>
  );
};

// one chain as a self-contained card in the Chains page's grid — logo
// avatar + name/slug up top, editable website, compact logo/image
// pickers, and the enabled toggle that actually distinguishes this page:
// whether this chain's data should be surfaced anywhere in the app. See
// the schema's own comment on `chains.enabled` — this flag doesn't itself
// stop services/ingest from archiving/parsing this chain, it's purely a
// display gate for downstream consumers to check.
export const ChainAdminCard = ({ chain }: IChainAdminCardProps) => {
  const [websiteUrl, setWebsiteUrl] = useState(chain.websiteUrl ?? '');

  const updateMutation = useUpdateChainMutation();
  const uploadLogoMutation = useUploadChainLogoMutation();
  const uploadImageMutation = useUploadChainImageMutation();

  const error = updateMutation.error ?? uploadLogoMutation.error ?? uploadImageMutation.error;
  const isDirty = websiteUrl !== (chain.websiteUrl ?? '');

  const handleSaveWebsite = () => {
    updateMutation.mutate({ chainId: chain.id, body: { websiteUrl: websiteUrl.trim() || null } });
  };

  return (
    <div className={`flex flex-col gap-3 rounded-lg border border-ink-2/10 bg-surface p-4 ${chain.enabled ? '' : 'opacity-60'}`}>
      <div className="flex items-start gap-2.5">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md border border-ink-2/10 bg-background">
          {chain.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- external/uploaded URL
            <img src={resolveAssetUrl(chain.logoUrl)} alt={chain.name} className="h-full w-full object-contain" />
          ) : (
            <span className="text-sm font-semibold text-ink-2/40">{chain.name.charAt(0)}</span>
          )}
        </div>
        <div className="min-w-0 flex-1 pt-0.5">
          <div className="flex items-center gap-2">
            <span className="truncate font-medium text-foreground">{chain.name}</span>
            {!chain.enabled ? (
              <span className="shrink-0 rounded-full bg-ink-2/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate">
                Disabled
              </span>
            ) : null}
          </div>
          <div className="text-xs text-slate">{chain.slug}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={websiteUrl}
          onChange={(e) => setWebsiteUrl(e.target.value)}
          placeholder="https://chain-website.com"
          className="w-full min-w-0 flex-1 rounded-md border border-ink-2/20 bg-background px-2 py-1 text-xs text-foreground focus:border-teal focus:outline-none"
        />
        {isDirty ? (
          <ActionButton variant="approve" onClick={handleSaveWebsite} loading={updateMutation.isPending}>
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
        <AssetPicker
          label="image"
          url={chain.imageUrl}
          entityName={chain.name}
          uploading={uploadImageMutation.isPending}
          onUpload={(file) => uploadImageMutation.mutate({ chainId: chain.id, file })}
        />
      </div>

      <label className="flex w-fit items-center gap-1.5 text-xs text-slate">
        <input
          type="checkbox"
          checked={chain.enabled}
          onChange={(e) => updateMutation.mutate({ chainId: chain.id, body: { enabled: e.target.checked } })}
        />
        Enabled in the application
      </label>

      {error ? <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(error, 'Something went wrong — try again.')}</FormBanner> : null}
    </div>
  );
};
