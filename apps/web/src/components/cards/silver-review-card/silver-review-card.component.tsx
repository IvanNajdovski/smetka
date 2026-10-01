'use client';

import { useState } from 'react';

import {
  useMarkReviewedMutation,
  useSetSaleTypeMutation,
  useSetSilverCategoryMutation,
} from '@/api/queries/admin/admin.queries';

import { QualityReviewLayerEnum, QualityReviewVerdictEnum } from '@smetka/shared-types';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { BrandPicker } from '@/components/inputs/brand-picker/brand-picker.component';
import type { IBrandPickerResult } from '@/components/inputs/brand-picker/brand-picker.types';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import { SALE_TYPE_OPTIONS } from './silver-review-card.constants';
import type { ISilverReviewCardProps } from './silver-review-card.types';

// One silver row: the raw listing text, then everything silver derived from
// it (name, brand, category, size) and which gold product it belongs to.
// The category can be changed in place; its gold product follows once all
// of that product's rows agree.
export const SilverReviewCard = ({ product, categories, onReviewed }: ISilverReviewCardProps) => {
  const markMutation = useMarkReviewedMutation();
  const categoryMutation = useSetSilverCategoryMutation();
  const saleTypeMutation = useSetSaleTypeMutation();

  const [current, setCurrent] = useState(product);
  // the picker holds every category — render it only when asked for, not
  // on all 30 cards up front
  const [picking, setPicking] = useState(false);
  const [pickingBrand, setPickingBrand] = useState(false);

  const error = markMutation.error ?? categoryMutation.error ?? saleTypeMutation.error;

  const changeCategory = (categoryId: string) =>
    categoryMutation.mutate(
      { silverProductId: product.id, categoryId },
      {
        onSuccess: (updated) => {
          setCurrent(updated);
          setPicking(false);
        },
      },
    );
  const brandResolved = ({ brandName, unbranded }: IBrandPickerResult) => {
    setCurrent((prev) => ({ ...prev, brandName, brandStatus: unbranded ? 'unbranded' : 'matched' }));
    setPickingBrand(false);
  };
  const setSaleType = (saleType: (typeof SALE_TYPE_OPTIONS)[number]['value']) =>
    saleTypeMutation.mutate(
      { productId: product.id, body: { saleType } },
      { onSuccess: () => setCurrent((prev) => ({ ...prev, saleType })) },
    );
  const mark = (verdict: QualityReviewVerdictEnum) =>
    markMutation.mutate(
      { layer: QualityReviewLayerEnum.Silver, productId: product.id, verdict },
      { onSuccess: () => onReviewed(product.id) },
    );

  return (
    <div className="rounded-lg border border-ink-2/10 bg-surface p-4 text-sm">
      <div className="text-foreground">
        <span className="mr-2 font-mono text-xs uppercase text-slate">{product.chainSlug}</span>
        {product.rawString}
      </div>
      <dl className="mt-2 grid grid-cols-[6rem_1fr] gap-x-3 gap-y-1 text-xs">
        <dt className="text-slate">Silver name</dt>
        <dd className="text-ink-2">{product.canonicalName}</dd>
        <dt className="text-slate">Brand</dt>
        <dd className="text-ink-2">
          <span className="flex flex-wrap items-center gap-2">
            {current.brandName ?? <span className="italic text-amber">none ({current.brandStatus})</span>}
            {current.brandRaw && !current.brandName ? (
              <span className="text-slate">hint: {current.brandRaw}</span>
            ) : null}
            {pickingBrand ? null : (
              <button type="button" onClick={() => setPickingBrand(true)} className="text-slate underline hover:text-foreground">
                change
              </button>
            )}
          </span>
          {pickingBrand ? (
            <BrandPicker
              productId={product.id}
              brandRaw={current.brandRaw}
              onResolved={brandResolved}
              onCancel={() => setPickingBrand(false)}
            />
          ) : null}
        </dd>
        <dt className="text-slate">Category</dt>
        <dd className="flex flex-wrap items-center gap-2 text-ink-2">
          {current.categoryPath ?? <span className="italic text-amber">none</span>}
          {picking ? (
            <select
              value=""
              onChange={(e) => e.target.value && changeCategory(e.target.value)}
              disabled={categoryMutation.isPending}
              className="max-w-56 rounded-md border border-ink-2/15 bg-surface px-1 py-0.5 text-xs text-foreground"
              aria-label="Change category"
              autoFocus
            >
              <option value="">{categoryMutation.isPending ? 'Moving…' : 'Pick a category…'}</option>
              {categories.map((dept) => (
                <optgroup key={dept.id} label={dept.name}>
                  {dept.subcategories.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          ) : (
            <button type="button" onClick={() => setPicking(true)} className="text-slate underline hover:text-foreground">
              change
            </button>
          )}
        </dd>
        <dt className="text-slate">Sale type</dt>
        <dd className="flex flex-wrap items-center gap-1 text-ink-2">
          {SALE_TYPE_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              title={option.hint}
              onClick={() => setSaleType(option.value)}
              disabled={saleTypeMutation.isPending}
              className={`rounded-md border px-2 py-0.5 ${
                current.saleType === option.value
                  ? 'border-teal/40 bg-teal/10 text-teal'
                  : 'border-ink-2/15 text-slate hover:border-ink-2/40 hover:text-foreground'
              }`}
            >
              {option.label}
            </button>
          ))}
          {current.saleType === 'undetermined' ? <span className="italic text-amber">undecided</span> : null}
        </dd>
        <dt className="text-slate">Size</dt>
        <dd className="text-ink-2">{product.size ?? <span className="italic">not parsed</span>}</dd>
        <dt className="text-slate">Price</dt>
        <dd className="text-ink-2">{product.price ? `${Math.round(Number(product.price))} ден` : '—'}</dd>
        <dt className="text-slate">Gold</dt>
        <dd className="text-ink-2">{product.goldProductName ?? <span className="italic">not matched yet</span>}</dd>
      </dl>

      {error ? (
        <div className="mt-3">
          <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(error, 'Something went wrong — try again.')}</FormBanner>
        </div>
      ) : null}

      <div className="mt-3 flex gap-3">
        <ActionButton variant="approve" onClick={() => mark(QualityReviewVerdictEnum.Ok)} loading={markMutation.isPending}>
          Looks right
        </ActionButton>
        <ActionButton variant="neutral" onClick={() => mark(QualityReviewVerdictEnum.Wrong)} loading={markMutation.isPending}>
          Wrong — flag it
        </ActionButton>
      </div>
    </div>
  );
};
