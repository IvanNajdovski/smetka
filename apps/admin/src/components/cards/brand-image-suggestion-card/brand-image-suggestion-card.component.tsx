'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';

import {
  useDecideBrandImageSuggestionMutation,
  useUploadBrandImageMutation,
  useUploadBrandLogoMutation,
} from '@/api/queries/admin/admin.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ImagePreviewModal } from '@/components/modals/image-preview-modal/image-preview-modal.component';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';
import { sourceHost } from '@/utils/helpers/source-url.helpers';

import type { IBrandImageSuggestionCardProps, TBrandSuggestionDecision } from './brand-image-suggestion-card.types';

// One brand with the logos or brand images a search found but nobody
// confirmed. Accepting one replaces the brand's current logo (or image) the
// way an upload does; rejecting deletes the local file. The current ones
// show beside them so the two can be compared; the name opens the brand.
// Upload (under the current logo / image) sets your own file instead, the
// same upload as the Brands page, and rejects the suggestions of that kind
// still open, so the card clears once nothing is left to decide.
export const BrandImageSuggestionCard = ({ item, onResolved }: IBrandImageSuggestionCardProps) => {
  const decide = useDecideBrandImageSuggestionMutation();

  const [decided, setDecided] = useState<Record<string, TBrandSuggestionDecision>>({});
  const decidedRef = useRef<Record<string, TBrandSuggestionDecision>>({});
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [logoUrl, setLogoUrl] = useState(item.logoUrl);
  const [imageUrl, setImageUrl] = useState(item.imageUrl);
  const uploadLogo = useUploadBrandLogoMutation();
  const uploadImage = useUploadBrandImageMutation();
  const logoInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);

  const settle = (id: string, accept: boolean) => {
    setError(null);
    decide.mutate(
      { id, body: { accept } },
      {
        onSuccess: (result) => {
          if (accept) {
            setLogoUrl(result.logoUrl);
            setImageUrl(result.imageUrl);
          }
          // a ref, not the render's state: an upload rejects several at once
          decidedRef.current = { ...decidedRef.current, [id]: result.status };
          setDecided(decidedRef.current);
          if (item.suggestions.every((s) => decidedRef.current[s.id])) onResolved(item.brandId);
        },
        onError: (e) => setError(e instanceof Error ? e.message : 'Could not save'),
      },
    );
  };

  const upload = (kind: 'logo' | 'image', file: File) => {
    setError(null);
    const mutation = kind === 'logo' ? uploadLogo : uploadImage;
    mutation.mutate(
      { brandId: item.brandId, file },
      {
        onSuccess: (brand) => {
          if (kind === 'logo') setLogoUrl(brand.logoUrl ?? null);
          else setImageUrl(brand.imageUrl ?? null);
          for (const s of item.suggestions) if (s.kind === kind && !decided[s.id]) settle(s.id, false);
        },
        onError: (e) => setError(e instanceof Error ? e.message : 'Could not upload'),
      },
    );
  };

  return (
    <div className="rounded-lg border border-line bg-surface p-4 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="min-w-0">
          <Link href={`/brands?q=${encodeURIComponent(item.brandName)}`} className="font-medium text-foreground hover:underline">
            {item.brandName}
          </Link>
          {item.brandNameEn ? <span className="ml-2 text-xs text-slate">{item.brandNameEn}</span> : null}
          {item.websiteUrl ? (
            <a href={item.websiteUrl} target="_blank" rel="noreferrer" className="ml-2 text-xs text-slate underline">
              {sourceHost(item.websiteUrl)}
            </a>
          ) : null}
        </div>
        <span className="text-xs text-slate">{item.goldCount} gold products</span>
      </div>
      {item.sampleProducts.length > 0 ? (
        <p className="mt-1 text-xs text-ink-2">{item.sampleProducts.join(' · ')}</p>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-4 text-[11px] text-slate">
        {(['logo', 'image'] as const).map((kind) => {
          const url = kind === 'logo' ? logoUrl : imageUrl;
          return (
            <div key={kind}>
              <div>Current {kind}</div>
              {url ? (
                <button
                  type="button"
                  onClick={() => setPreview(url)}
                  className={`mt-0.5 flex h-16 w-16 items-center justify-center overflow-hidden rounded-lg border border-line ${logoPlateClass()}`}
                  aria-label={`Preview current ${kind}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- uploaded/external URL */}
                  <img src={resolveAssetUrl(url)} alt="" className="h-full w-full object-contain" />
                </button>
              ) : (
                <div className="mt-0.5 flex h-16 w-16 items-center justify-center rounded-lg border border-dashed border-line">
                  none
                </div>
              )}
              <input
                ref={kind === 'logo' ? logoInput : imageInput}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/avif,image/jxl,.jxl,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) upload(kind, file);
                  e.target.value = '';
                }}
              />
              <div className="mt-1.5">
              <ActionButton
                size="sm"
                variant="neutral"
                disabled={(kind === 'logo' ? uploadLogo : uploadImage).isPending}
                onClick={() => (kind === 'logo' ? logoInput : imageInput).current?.click()}
              >
                {(kind === 'logo' ? uploadLogo : uploadImage).isPending ? 'Uploading…' : `Upload ${kind} instead`}
              </ActionButton>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {item.suggestions.map((s) => {
          const state = decided[s.id];
          return (
            <div
              key={s.id}
              className={`flex flex-col gap-2 rounded-lg border p-2 ${
                state === 'accepted' ? 'border-teal' : state === 'rejected' ? 'border-line opacity-40' : 'border-line'
              }`}
            >
              <span className="text-xs font-medium uppercase tracking-wide text-slate">{s.kind}</span>
              <button
                type="button"
                onClick={() => setPreview(s.fileUrl)}
                className={`h-32 w-full rounded-lg ${s.kind === 'logo' ? logoPlateClass() : ''}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- local suggestion file */}
                <img src={resolveAssetUrl(s.fileUrl)} alt={item.brandName} className="h-full w-full object-contain p-2" />
              </button>
              <a
                href={s.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="truncate text-xs text-slate underline hover:text-foreground"
              >
                {sourceHost(s.sourceUrl)}
              </a>
              {s.note ? <p className="text-xs text-ink-2">{s.note}</p> : null}
              {state ? (
                <p className={`text-xs ${state === 'accepted' ? 'text-teal' : 'text-slate'}`}>{state}</p>
              ) : (
                <div className="flex flex-wrap gap-1">
                  <ActionButton size="sm" variant="approve" disabled={decide.isPending} onClick={() => settle(s.id, true)}>
                    {(s.kind === 'logo' ? logoUrl : imageUrl) ? 'Replace' : 'Accept'}
                  </ActionButton>
                  <ActionButton size="sm" variant="reject" disabled={decide.isPending} onClick={() => settle(s.id, false)}>
                    Reject
                  </ActionButton>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {error ? <p className="mt-2 text-xs text-danger">{error}</p> : null}
      <ImagePreviewModal url={preview} alt={item.brandName} onClose={() => setPreview(null)} />
    </div>
  );
};
