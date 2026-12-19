'use client';

import { useState } from 'react';

import type { IGoldImageCheckProduct } from '@smetka/shared-types';

import { useDecideImageCheckMutation } from '@/api/queries/admin/admin.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ImagePreviewModal } from '@/components/modals/image-preview-modal/image-preview-modal.component';
import { resolveAssetUrl, resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { sourceHost } from '@/utils/helpers/source-url.helpers';

import { IMAGE_CHECK_REASON_LABELS } from './image-check-card.constants';
import type { IImageCheckCardProps } from './image-check-card.types';

// One photo that may belong to a listing that left its product (a split,
// unlink or move). Left: the product it sits on; right: the listing's
// product now. Keep it, remove it, or move it across.
export const ImageCheckCard = ({ item, onResolved }: IImageCheckCardProps) => {
  const decide = useDecideImageCheckMutation();
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const act = (action: 'keep' | 'remove' | 'move') => {
    setError(null);
    decide.mutate(
      { id: item.id, body: { action } },
      {
        onSuccess: () => onResolved(item.id),
        onError: (e) => setError(e instanceof Error ? e.message : 'Could not save'),
      },
    );
  };

  const side = (title: string, product: IGoldImageCheckProduct, highlight?: string) => (
    <div className="min-w-0 flex-1">
      <p className="text-xs text-slate">{title}</p>
      <a href={`/gold/${product.id}`} target="_blank" rel="noreferrer" className="font-medium text-foreground underline">
        {product.name}
      </a>
      {product.nameEn ? <div className="text-xs text-slate">{product.nameEn}</div> : null}
      <ul className="mt-1 space-y-0.5 text-xs text-ink-2">
        {product.listings.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      <ul className="mt-2 flex flex-wrap gap-2">
        {product.images.map((image) => (
          <li key={image.id}>
            <button
              type="button"
              onClick={() => setPreview(image.url)}
              className={`h-16 w-16 rounded-lg border ${image.id === highlight ? 'border-danger' : 'border-line'}`}
              aria-label="Preview image"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- uploaded or external URL, not a static asset */}
              <img src={resolveThumbUrl(image.url)} alt="" className="h-full w-full object-contain" />
            </button>
          </li>
        ))}
        {product.images.length === 0 ? <li className="text-xs text-slate">no photo</li> : null}
      </ul>
    </div>
  );

  return (
    <div className="rounded-lg border border-line bg-surface p-4 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-xs text-danger">{IMAGE_CHECK_REASON_LABELS[item.reason]}</p>
        <span className="text-xs text-slate">{new Date(item.createdAt).toLocaleDateString()}</span>
      </div>
      <p className="mt-1 text-xs text-ink-2">
        Listing that left: <span className="font-medium">{item.listing.chain}</span> · {item.listing.rawString}
        {item.listing.brandName ? ` · ${item.listing.brandName}` : ''}
      </p>

      <div className="mt-3 flex flex-col gap-4 md:flex-row">
        <div className="flex w-48 shrink-0 flex-col gap-2">
          <button type="button" onClick={() => setPreview(item.image.url)} className="h-48 w-48 rounded-lg border border-danger" aria-label="Preview image">
            {/* eslint-disable-next-line @next/next/no-img-element -- uploaded or external URL, not a static asset */}
            <img src={resolveAssetUrl(item.image.url)} alt={item.product.name} className="h-full w-full object-contain" />
          </button>
          <p className="truncate text-xs text-slate">
            {item.image.position === 0 ? 'Primary · ' : ''}
            {item.image.sourceUrl ? sourceHost(item.image.sourceUrl) : item.image.source}
          </p>
        </div>
        {side('On product', item.product, item.image.id)}
        {item.listingProduct ? (
          side('The listing is now on', item.listingProduct)
        ) : (
          <div className="min-w-0 flex-1 text-xs text-slate">The listing has no gold product yet (the night run gives it one).</div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-1">
        <ActionButton size="sm" variant="neutral" disabled={decide.isPending} onClick={() => act('keep')}>
          Keep, it shows this product
        </ActionButton>
        <ActionButton size="sm" variant="approve" disabled={decide.isPending || !item.listingProduct} onClick={() => act('move')}>
          Move to the listing’s product
        </ActionButton>
        <ActionButton size="sm" variant="reject" disabled={decide.isPending} onClick={() => act('remove')}>
          Remove
        </ActionButton>
      </div>

      {error ? <p className="mt-2 text-xs text-danger">{error}</p> : null}
      <ImagePreviewModal url={preview} alt={item.product.name} onClose={() => setPreview(null)} />
    </div>
  );
};
