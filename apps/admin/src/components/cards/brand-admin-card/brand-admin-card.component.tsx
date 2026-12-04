'use client';

import { useState } from 'react';

import {
  useBrandProductsQuery,
  useUpdateBrandMutation,
  useUploadBrandImageMutation,
  useUploadBrandLogoMutation,
} from '@/api/queries/admin/admin.queries';

import { AssetPicker } from '@/components/inputs/asset-picker/asset-picker.component';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@smetka/ui';
import { BrandDistributors } from '@/components/inputs/brand-distributors/brand-distributors.component';
import { ManufacturerPicker } from '@/components/inputs/manufacturer-picker/manufacturer-picker.component';
import { StoreBrandPicker } from '@/components/inputs/store-brand-picker/store-brand-picker.component';
import { Pagination } from '@/components/navigation/pagination/pagination.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';
import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';

import type { IBrandAdminCardProps } from './brand-admin-card.types';

// one brand as a self-contained card in the Brands page's grid — logo
// avatar + name up top, editable website, compact logo/image pickers, the
// flag-for-review checkbox, and an expandable product list. The
// "collect what automation missed by hand" flow the user asked for
// (services/ingest/brand_logos.py covers the automated side).
// initial render cap for a brand's product list — real perf issue found
// live 2026-09-05: a high-count brand (Nivea, 525 products) rendered
// every row into the DOM at once inside a fixed-height scroll container,
// heavy enough that even a screenshot tool timed out capturing the page.
// "Show N more" grows the cap in place rather than reaching for a
// virtualized-list library — this is an admin utility glanced at
// occasionally, not a perf-critical view.
const PRODUCTS_PAGE_SIZE = 20;

export const BrandAdminCard = ({ brand, selected, onToggleSelect }: IBrandAdminCardProps) => {
  const [websiteUrl, setWebsiteUrl] = useState(brand.websiteUrl ?? '');
  const [showProducts, setShowProducts] = useState(false);
  const [productsPage, setProductsPage] = useState(0);

  const updateMutation = useUpdateBrandMutation();
  const uploadLogoMutation = useUploadBrandLogoMutation();
  const uploadImageMutation = useUploadBrandImageMutation();
  const productsQuery = useBrandProductsQuery(brand.id, productsPage, PRODUCTS_PAGE_SIZE, showProducts);

  const error = updateMutation.error ?? uploadLogoMutation.error ?? uploadImageMutation.error;
  const isDirty = websiteUrl !== (brand.websiteUrl ?? '');

  const missing = [
    brand.websiteUrl ? null : 'website',
    brand.logoUrl ? null : 'logo',
    brand.imageUrl ? null : 'image',
  ].filter((part): part is string => part !== null);

  const handleSaveWebsite = () => {
    updateMutation.mutate({ brandId: brand.id, body: { websiteUrl: websiteUrl.trim() || null } });
  };

  return (
    <div
      className={`flex flex-col gap-3 rounded-lg border bg-surface p-4 transition-colors ${
        selected ? 'border-teal ring-2 ring-teal/20' : 'border-line'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggleSelect}
          className="mt-5 shrink-0 accent-teal"
          aria-label={`Select ${brand.canonicalName} for merge`}
        />
        <div className={`flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line ${logoPlateClass(brand.logoOnDark)}`}>
          {brand.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- external/uploaded URL
            <img src={resolveThumbUrl(brand.logoUrl)} alt={brand.canonicalName} className="h-full w-full object-contain" />
          ) : (
            <span className="text-sm font-semibold text-ink-2/40">{brand.canonicalName.charAt(0)}</span>
          )}
        </div>
        <div className="min-w-0 flex-1 pt-0.5">
          <div className="truncate font-medium text-foreground" title={brand.canonicalName}>
            {brand.canonicalName}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate">
            <span>
              {brand.productCount.toLocaleString()} product{brand.productCount === 1 ? '' : 's'}
            </span>
            {brand.maxChains ? (
              <span title="Chains selling this brand's most widely sold product">
                · up to {brand.maxChains} chain{brand.maxChains === 1 ? '' : 's'}
              </span>
            ) : null}
            {missing.length > 0 ? (
              <span className="rounded-chip bg-amber-soft px-2 py-0.5 text-[11px] text-foreground">no {missing.join(', ')}</span>
            ) : null}
            {brand.logoSourceUrl ? (
              <a
                href={brand.logoSourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] text-teal underline-offset-2 hover:underline"
              >
                logo source ↗
              </a>
            ) : null}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="url"
          aria-label={`${brand.canonicalName} website`}
          value={websiteUrl}
          onChange={(e) => setWebsiteUrl(e.target.value)}
          placeholder="https://brand-website.com"
          className="w-full min-w-0 flex-1 rounded-lg border border-line bg-background px-2.5 py-1.5 text-xs text-foreground outline-none transition-colors placeholder:text-slate/60 focus:border-teal focus:ring-2 focus:ring-teal/20"
        />
        {isDirty ? (
          <ActionButton variant="primary" size="sm" onClick={handleSaveWebsite} loading={updateMutation.isPending}>
            Save
          </ActionButton>
        ) : null}
      </div>

      <div className="flex flex-col gap-3">
        <AssetPicker
          label="logo"
          bothBackgrounds
          url={brand.logoUrl}
          entityName={brand.canonicalName}
          uploading={uploadLogoMutation.isPending}
          onUpload={(file) => uploadLogoMutation.mutate({ brandId: brand.id, file })}
        />
        <AssetPicker
          label="image"
          url={brand.imageUrl}
          entityName={brand.canonicalName}
          uploading={uploadImageMutation.isPending}
          onUpload={(file) => uploadImageMutation.mutate({ brandId: brand.id, file })}
        />
      </div>

      <ManufacturerPicker brandId={brand.id} manufacturerId={brand.manufacturerId} manufacturerName={brand.manufacturerName} />
      <BrandDistributors brandId={brand.id} distributors={brand.distributors} />
      <StoreBrandPicker brandId={brand.id} chainId={brand.privateLabelChainId} chainName={brand.privateLabelChainName} />

      <label className="flex w-fit items-center gap-1.5 text-xs text-slate">
        <input
          type="checkbox"
          className="accent-teal"
          checked={brand.checkRelatedProducts}
          onChange={(e) => updateMutation.mutate({ brandId: brand.id, body: { checkRelatedProducts: e.target.checked } })}
        />
        Flag for product review
      </label>

      {error ? <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(error, 'Something went wrong — try again.')}</FormBanner> : null}

      <div className="mt-auto border-t border-line pt-2">
        <button
          type="button"
          onClick={() => {
            setShowProducts((v) => !v);
            setProductsPage(0);
          }}
          className="text-xs text-teal hover:underline"
        >
          {showProducts ? 'Hide products' : `Show products (${brand.productCount})`}
        </button>

        {showProducts ? (
          <div className="mt-2">
            <ul className="space-y-1">
              {productsQuery.isLoading ? (
                <li className="text-xs text-slate">Loading…</li>
              ) : productsQuery.data && productsQuery.data.items.length > 0 ? (
                productsQuery.data.items.map((product) => (
                  <li key={product.id} className="text-xs text-slate">
                    <span className="font-mono uppercase text-ink-2">{product.chainSlug}</span>
                    <span className="ml-1.5 text-foreground">{product.canonicalName}</span>
                    <span className="ml-1.5 italic">({product.rawString})</span>
                    {product.categoryName ? <span className="ml-1.5">— {product.categoryName}</span> : null}
                  </li>
                ))
              ) : (
                <li className="text-xs text-slate">No products linked to this brand.</li>
              )}
            </ul>
            {productsQuery.data?.total ? (
              <div className="mt-2">
                <Pagination
                  page={productsPage}
                  pageSize={PRODUCTS_PAGE_SIZE}
                  total={productsQuery.data.total}
                  onChange={setProductsPage}
                />
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
};
