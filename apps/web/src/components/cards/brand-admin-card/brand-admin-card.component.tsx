'use client';

import { useRef, useState } from 'react';

import {
  useBrandProductsQuery,
  useUpdateBrandMutation,
  useUploadBrandImageMutation,
  useUploadBrandLogoMutation,
} from '@/api/queries/admin/admin.queries';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';

import type { IBrandAdminCardProps } from './brand-admin-card.types';

// one asset slot (logo OR image) — same thumbnail + hidden-file-input +
// "Upload" trigger shape for both, just pointed at a different field and
// mutation. Kept as an inline sub-component rather than its own file:
// nothing outside this card renders one on its own.
const AssetSlot = ({
  label,
  url,
  brandName,
  onUpload,
  uploading,
}: {
  label: string;
  url: string | undefined;
  brandName: string;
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
    <div className="flex flex-col items-center gap-1">
      <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-md border border-ink-2/10 bg-background">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- external/uploaded URLs, not a static asset
          <img src={resolveAssetUrl(url)} alt={`${brandName} ${label}`} className="h-full w-full object-contain" />
        ) : (
          <span className="text-[10px] text-slate">No {label}</span>
        )}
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
        {uploading ? 'Uploading…' : label}
      </button>
    </div>
  );
};

// one brand in the admin Brands page: separate logo (clean brand mark)
// and image (broader representative photo) slots, plus an editable
// website URL — the "collect what automation missed by hand" flow the
// user asked for, per this session's brand-verification discussion
// (services/ingest/brand_logos.py covers the automated side, this covers
// the manual one).
// initial render cap for a brand's product list — real perf issue found
// live 2026-09-05: a high-count brand (Nivea, 525 products) rendered
// every row into the DOM at once inside a fixed-height scroll container,
// heavy enough that even a screenshot tool timed out capturing the page.
// "Show N more" grows the cap in place rather than reaching for a
// virtualized-list library — this is an admin utility glanced at
// occasionally, not a perf-critical view.
const PRODUCTS_PAGE_SIZE = 50;

export const BrandAdminCard = ({ brand, selected, onToggleSelect }: IBrandAdminCardProps) => {
  const [websiteUrl, setWebsiteUrl] = useState(brand.websiteUrl ?? '');
  const [showProducts, setShowProducts] = useState(false);
  const [productsShown, setProductsShown] = useState(PRODUCTS_PAGE_SIZE);

  const updateMutation = useUpdateBrandMutation();
  const uploadLogoMutation = useUploadBrandLogoMutation();
  const uploadImageMutation = useUploadBrandImageMutation();
  const productsQuery = useBrandProductsQuery(brand.id, showProducts);

  const error = updateMutation.error ?? uploadLogoMutation.error ?? uploadImageMutation.error;
  const isDirty = websiteUrl !== (brand.websiteUrl ?? '');

  const handleSaveWebsite = () => {
    updateMutation.mutate({ brandId: brand.id, body: { websiteUrl: websiteUrl.trim() || null } });
  };

  return (
    <div className="flex items-start gap-4 rounded-lg border border-ink-2/10 bg-surface p-4">
      <input
        type="checkbox"
        checked={selected}
        onChange={onToggleSelect}
        className="mt-1"
        aria-label={`Select ${brand.canonicalName} for merge`}
      />
      <AssetSlot
        label="logo"
        url={brand.logoUrl}
        brandName={brand.canonicalName}
        uploading={uploadLogoMutation.isPending}
        onUpload={(file) => uploadLogoMutation.mutate({ brandId: brand.id, file })}
      />
      <AssetSlot
        label="image"
        url={brand.imageUrl}
        brandName={brand.canonicalName}
        uploading={uploadImageMutation.isPending}
        onUpload={(file) => uploadImageMutation.mutate({ brandId: brand.id, file })}
      />

      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="font-medium text-foreground">{brand.canonicalName}</span>
          <span className="text-xs text-slate">{brand.productCount} product{brand.productCount === 1 ? '' : 's'}</span>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={websiteUrl}
            onChange={(e) => setWebsiteUrl(e.target.value)}
            placeholder="https://brand-website.com"
            className="w-64 rounded-md border border-ink-2/20 bg-background px-2 py-1 text-xs text-foreground focus:border-teal focus:outline-none"
          />
          {isDirty ? (
            <ActionButton variant="approve" onClick={handleSaveWebsite} loading={updateMutation.isPending}>
              Save
            </ActionButton>
          ) : null}
        </div>
        <label className="mt-1.5 flex w-fit items-center gap-1.5 text-xs text-slate">
          <input
            type="checkbox"
            checked={brand.checkRelatedProducts}
            onChange={(e) => updateMutation.mutate({ brandId: brand.id, body: { checkRelatedProducts: e.target.checked } })}
          />
          Flag for product review
        </label>
        {error ? (
          <div className="mt-1.5">
            <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(error, 'Something went wrong — try again.')}</FormBanner>
          </div>
        ) : null}

        <button
          type="button"
          onClick={() => {
            setShowProducts((v) => !v);
            setProductsShown(PRODUCTS_PAGE_SIZE);
          }}
          className="mt-2 text-xs text-teal hover:underline"
        >
          {showProducts ? 'Hide products' : `Show products (${brand.productCount})`}
        </button>

        {showProducts ? (
          <div className="mt-2 max-h-64 overflow-y-auto border-t border-ink-2/10 pt-2">
            <ul className="space-y-1">
              {productsQuery.isLoading ? (
                <li className="text-xs text-slate">Loading…</li>
              ) : productsQuery.data && productsQuery.data.length > 0 ? (
                productsQuery.data.slice(0, productsShown).map((product) => (
                  <li key={`${product.source}-${product.id}`} className="text-xs text-slate">
                    <span className="font-mono uppercase text-ink-2">{product.source}</span>
                    {product.chainSlug ? <span className="ml-1 font-mono uppercase">{product.chainSlug}</span> : null}
                    <span className="ml-1.5 text-foreground">{product.canonicalName}</span>
                    {product.rawString ? <span className="ml-1.5 italic">({product.rawString})</span> : null}
                    {product.categoryName ? <span className="ml-1.5">— {product.categoryName}</span> : null}
                  </li>
                ))
              ) : (
                <li className="text-xs text-slate">No products linked to this brand.</li>
              )}
            </ul>
            {productsQuery.data && productsQuery.data.length > productsShown ? (
              <button
                type="button"
                onClick={() => setProductsShown((n) => n + PRODUCTS_PAGE_SIZE)}
                className="mt-1.5 text-xs text-teal hover:underline"
              >
                Show {Math.min(PRODUCTS_PAGE_SIZE, productsQuery.data.length - productsShown)} more
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
};
