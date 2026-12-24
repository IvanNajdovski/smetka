'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';

import { GoldStatusEnum } from '@smetka/shared-types';

import { useCatalogCategoriesQuery } from '@/api/queries/admin/admin.queries';
import { useGoldQuery, useUpdateGoldMutation } from '@/api/queries/admin/admin-data.queries';
import { SITE_URL } from '@/utils/constants/site.constants';
import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';
import { ProductEditForm } from '@/components/forms/product-edit-form/product-edit-form.component';
import { FormBanner, Skeleton } from '@smetka/ui';
import { GoldImageList } from '@/components/lists/gold-image-list/gold-image-list.component';
import { GoldLinkSearch } from '@/components/lists/gold-link-search/gold-link-search.component';
import { GoldMemberList } from '@/components/lists/gold-member-list/gold-member-list.component';
import { GoldMergeSearch } from '@/components/lists/gold-merge-search/gold-merge-search.component';
import { GoldPackItemList } from '@/components/lists/gold-pack-item-list/gold-pack-item-list.component';
import { GoldWarningList } from '@/components/lists/gold-warning-list/gold-warning-list.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

const GoldDetailPage = () => {
  const { id } = useParams<{ id: string }>();
  const goldQuery = useGoldQuery(id);
  const categoriesQuery = useCatalogCategoriesQuery();
  const updateMutation = useUpdateGoldMutation();
  const [savedAt, setSavedAt] = useState(0);
  const gold = goldQuery.data;

  return (
    <AdminShell title="Gold" wide>
      <Link href="/gold" className="text-sm text-teal hover:underline">
        ← Gold
      </Link>
      {goldQuery.isLoading ? (
        <Skeleton className="mt-4 h-96 w-full" />
      ) : goldQuery.error || !gold ? (
        <div className="mt-4">
          <FormBanner tone="error">
            {ErrorHelpers.getApiErrorMessage(goldQuery.error, 'Could not load this product (merged into another, or deleted).')}
          </FormBanner>
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-8">
          <header>
            <div className="flex flex-wrap items-baseline gap-3">
              <h1 className="text-xl font-semibold text-foreground">{gold.canonicalName}</h1>
              {gold.status === GoldStatusEnum.Pending ? (
                <span className="rounded-chip bg-amber-soft px-2 py-0.5 text-xs text-amber">
                  held{gold.releaseBlockers?.length ? `: ${gold.releaseBlockers.join(', ')}` : ''}
                </span>
              ) : (
                <a href={`${SITE_URL}/products/${gold.id}`} target="_blank" rel="noreferrer" className="text-xs text-teal hover:underline">
                  Public page ↗
                </a>
              )}
            </div>
            <p className="mt-1 text-sm text-slate">
              {gold.chainCount} chains · {gold.listingCount} listings
              {gold.barcodes.length ? ` · barcodes ${gold.barcodes.join(', ')}` : ''}
              {gold.bonusValue ? ` · bonus +${gold.bonusValue}` : ''}
              {gold.setKind ? ` · ${gold.setKind}` : ''}
            </p>
          </header>

          <GoldWarningList goldId={gold.id} />

          <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
            <section>
              <h2 className="mb-3 text-sm font-semibold text-foreground">Details</h2>
              <ProductEditForm
                key={`${gold.id}-${savedAt}`}
                categories={categoriesQuery.data ?? []}
                values={{
                  canonicalName: gold.canonicalName,
                  canonicalNameEn: gold.canonicalNameEn,
                  brand: gold.brandId ? { id: gold.brandId, name: gold.brandName ?? '' } : null,
                  categoryId: gold.categoryId,
                  categoryName: gold.categoryName ? [gold.departmentName, gold.categoryName].filter(Boolean).join(' › ') : undefined,
                  variant: gold.variant,
                  sizeValue: gold.sizeValue,
                  sizeUnit: gold.sizeUnit,
                  packageSize: gold.packageSize,
                  saleType: gold.saleType,
                }}
                saving={updateMutation.isPending}
                error={updateMutation.error ? ErrorHelpers.getApiErrorMessage(updateMutation.error, 'Could not save.') : undefined}
                notice={savedAt ? 'Saved' : undefined}
                // without `listing`, the form sends no listing-only fields
                onSave={(body) => updateMutation.mutate({ id: gold.id, body }, { onSuccess: () => setSavedAt(Date.now()) })}
              />
            </section>
            <section>
              <h2 className="mb-3 text-sm font-semibold text-foreground">Images</h2>
              <GoldImageList productId={gold.id} images={gold.images} />
            </section>
          </div>

          <section>
            <h2 className="mb-1 text-sm font-semibold text-foreground">Pack contents</h2>
            <p className="mb-3 text-xs text-slate">
              For a gift or New Year pack: each item it holds, linked to its own product.
            </p>
            <GoldPackItemList goldId={gold.id} items={gold.packItems} />
            {gold.inPacks.length ? (
              <p className="mt-3 text-xs text-slate">
                In packs:{' '}
                {gold.inPacks.map((p, i) => (
                  <span key={p.id}>
                    {i ? ', ' : ''}
                    <Link href={`/gold/${p.id}`} className="text-teal hover:underline">
                      {p.canonicalName}
                    </Link>
                  </span>
                ))}
              </p>
            ) : null}
          </section>

          <section>
            <h2 className="mb-3 text-sm font-semibold text-foreground">Listings</h2>
            <GoldMemberList goldId={gold.id} members={gold.members} />
          </section>

          <div className="grid grid-cols-1 gap-8 pb-10 lg:grid-cols-2">
            <section>
              <h2 className="mb-1 text-sm font-semibold text-foreground">Link a listing</h2>
              <p className="mb-3 text-xs text-slate">
                Moves a chain listing into this product as a person&apos;s link, which no automated cleanup undoes.
              </p>
              <GoldLinkSearch goldId={gold.id} />
            </section>
            <section>
              <h2 className="mb-1 text-sm font-semibold text-foreground">Merge a duplicate into this one</h2>
              <p className="mb-3 text-xs text-slate">Its listings, images and barcodes move here, and the duplicate is deleted.</p>
              <GoldMergeSearch goldId={gold.id} />
            </section>
          </div>
        </div>
      )}
    </AdminShell>
  );
};

export default GoldDetailPage;
