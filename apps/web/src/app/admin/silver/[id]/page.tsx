'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';

import { useCatalogCategoriesQuery } from '@/api/queries/admin/admin.queries';
import { useSilverQuery, useUpdateSilverMutation } from '@/api/queries/admin/admin-data.queries';
import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';
import { ProductEditForm } from '@/components/forms/product-edit-form/product-edit-form.component';
import { Skeleton } from '@/components/indicators/skeleton/skeleton.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';

const SilverDetailPage = () => {
  const { id } = useParams<{ id: string }>();
  const silverQuery = useSilverQuery(id);
  const categoriesQuery = useCatalogCategoriesQuery();
  const updateMutation = useUpdateSilverMutation();
  const [savedAt, setSavedAt] = useState(0);
  const row = silverQuery.data;

  return (
    <AdminShell title="Silver" wide>
      <Link href="/admin/silver" className="text-sm text-teal hover:underline">
        ← Silver
      </Link>
      {silverQuery.isLoading ? (
        <Skeleton className="mt-4 h-96 w-full" />
      ) : silverQuery.error || !row ? (
        <div className="mt-4">
          <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(silverQuery.error, 'Could not load this listing.')}</FormBanner>
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <section>
            <h1 className="text-xl font-semibold text-foreground">{row.canonicalName}</h1>
            <p className="mt-1 text-sm text-slate">
              {row.chainName} lists it as <span className="font-medium text-ink-2">“{row.rawString}”</span>
            </p>
            {row.nameReview || row.englishReview ? (
              <div className="mt-3">
                <FormBanner tone="error">
                  {[row.nameReview && `Name: ${row.nameReview}`, row.englishReview && `English: ${row.englishReview}`].filter(Boolean).join(' · ')}
                </FormBanner>
              </div>
            ) : null}
            <div className="mt-5">
              <ProductEditForm
                key={`${row.id}-${savedAt}`}
                listing
                categories={categoriesQuery.data ?? []}
                values={{
                  canonicalName: row.canonicalName,
                  canonicalNameEn: row.canonicalNameEn,
                  brand: row.brandId ? { id: row.brandId, name: row.brandName ?? '' } : null,
                  categoryId: row.categoryId,
                  categoryName: row.categoryName ? [row.departmentName, row.categoryName].filter(Boolean).join(' › ') : undefined,
                  variant: row.variant,
                  sizeValue: row.sizeValue,
                  sizeUnit: row.sizeUnit,
                  packageSize: row.packageSize,
                  saleType: row.saleType,
                  packaging: row.packaging,
                  barcode: row.barcode,
                  chainSku: row.chainSku,
                }}
                saving={updateMutation.isPending}
                error={updateMutation.error ? ErrorHelpers.getApiErrorMessage(updateMutation.error, 'Could not save.') : undefined}
                notice={savedAt ? 'Saved' : undefined}
                onSave={(body) => updateMutation.mutate({ id: row.id, body }, { onSuccess: () => setSavedAt(Date.now()) })}
              />
            </div>
            <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-1 text-xs text-slate sm:grid-cols-3">
              <div>
                <dt>Check</dt>
                <dd className="text-ink-2">
                  {row.checkStatus ?? '—'}
                  {row.checkBlockers?.length ? ` (${row.checkBlockers.join(', ')})` : ''}
                </dd>
              </div>
              <div>
                <dt>Bonus / set</dt>
                <dd className="text-ink-2">{[row.bonusValue && `+${row.bonusValue}`, row.setKind].filter(Boolean).join(' · ') || '—'}</dd>
              </div>
              <div>
                <dt>Made</dt>
                <dd className="text-ink-2">
                  {row.createdAt.slice(0, 10)}
                  {row.createdByModel ? ` by ${row.createdByModel}` : ''}
                </dd>
              </div>
              {row.updatedAt ? (
                <div>
                  <dt>Last edited</dt>
                  <dd className="text-ink-2">
                    {row.updatedAt.slice(0, 10)}
                    {row.updatedByModel ? ` by ${row.updatedByModel}` : ' by a person'}
                  </dd>
                </div>
              ) : null}
            </dl>
          </section>

          <aside className="flex flex-col gap-6">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Gold product</h2>
              {row.goldProductId ? (
                <Link href={`/admin/gold/${row.goldProductId}`} className="mt-1 block text-sm text-teal hover:underline">
                  {row.goldName}
                </Link>
              ) : (
                <p className="mt-1 text-sm italic text-slate">Not in a gold product yet.</p>
              )}
              <p className="mt-1 text-xs text-slate">To move it, open the gold product it belongs in and use Link a listing.</p>
            </div>
            <div>
              <h2 className="text-sm font-semibold text-foreground">Prices by store</h2>
              {row.prices.length ? (
                <ul className="mt-2 divide-y divide-line rounded-lg border border-line text-xs">
                  {row.prices.map((p) => (
                    <li key={`${p.storeName}-${p.since}`} className="flex items-center justify-between gap-2 px-3 py-1.5">
                      <span className="min-w-0">
                        <span className="block truncate text-ink-2">{p.storeName}</span>
                        <span className="text-slate">
                          {p.city} · {p.since}–{p.until}
                        </span>
                      </span>
                      <span className={`whitespace-nowrap font-medium ${p.isPromo ? 'text-amber' : 'text-foreground'}`}>
                        {formatDenars(p.price)}
                        {p.regularPrice && p.regularPrice !== p.price ? (
                          <span className="ml-1 text-slate line-through">{formatDenars(p.regularPrice)}</span>
                        ) : null}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-sm italic text-slate">No prices archived.</p>
              )}
            </div>
          </aside>
        </div>
      )}
    </AdminShell>
  );
};

export default SilverDetailPage;
