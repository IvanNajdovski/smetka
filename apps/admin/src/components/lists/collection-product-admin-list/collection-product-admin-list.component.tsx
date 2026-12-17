'use client';

import Link from 'next/link';
import { FormBanner } from '@smetka/ui';
import { AdminCollectionViewEnum } from '@smetka/shared-types';

import { useAdminCollectionsQuery, useCollectionProductMutation, useCollectionProductsQuery } from '@/api/queries/admin/admin-data.queries';
import { useAdminListParams } from '@/hooks/use-admin-list-params/use-admin-list-params.hook';
import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';
import { AdminDataList } from '@/components/layouts/admin-data-list/admin-data-list.component';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';

import { COLLECTION_PRODUCTS_PAGE_SIZE, COLLECTION_VIEW_FILTERS } from './collection-product-admin-list.constants';
import type { ICollectionProductAdminListProps } from './collection-product-admin-list.types';

// One collection's products on Admin > Collections > <name>: what it shows
// (the rule's picks plus those added, minus those taken out), or only the
// corrections, or any released product to add one. Each row adds, takes out
// or undoes a correction; the site shows it within 10 minutes (at once on
// this machine's API).
export const CollectionProductAdminList = ({ slug }: ICollectionProductAdminListProps) => {
  const params = useAdminListParams();
  const view = COLLECTION_VIEW_FILTERS.find((f) => params.filters.has(f.key))?.key ?? AdminCollectionViewEnum.In;
  const collections = useAdminCollectionsQuery();
  const collection = collections.data?.find((c) => c.slug === slug);
  const productsQuery = useCollectionProductsQuery(slug, {
    view,
    search: params.query,
    limit: COLLECTION_PRODUCTS_PAGE_SIZE,
    offset: params.page * COLLECTION_PRODUCTS_PAGE_SIZE,
  });
  const mutation = useCollectionProductMutation(slug);
  const data = productsQuery.data;

  return (
    <AdminDataList
      title={collection ? `${collection.name.en} · ${collection.name.mk}` : slug}
      description={
        <>
          <Link href="/collections" className="text-teal hover:underline">
            ← All collections
          </Link>
          {' · '}
          Released products only (the site also needs a photo and a price today). &quot;Any product&quot; with a search finds one to add.
        </>
      }
      searchPlaceholder="Search by name…"
      filters={COLLECTION_VIEW_FILTERS}
      params={params}
      total={data?.total}
      pageSize={COLLECTION_PRODUCTS_PAGE_SIZE}
      isLoading={productsQuery.isLoading}
      isFetching={productsQuery.isPlaceholderData}
      isEmpty={!data?.items.length}
    >
      {mutation.error ? <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(mutation.error, "Couldn't save: try again.")}</FormBanner> : null}
      <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
        {data?.items.map((p) => (
          <li key={p.goldProductId} className="flex items-center gap-3 p-3 text-sm">
            <span className="size-12 shrink-0 overflow-hidden rounded-control bg-photo">
              {p.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- R2 images
                <img src={resolveThumbUrl(p.imageUrl)} alt="" className="size-full object-contain mix-blend-multiply" />
              ) : null}
            </span>
            <div className="min-w-0 flex-1">
              <Link href={`/gold/${p.goldProductId}`} className="font-medium text-foreground hover:text-teal hover:underline">
                {p.name}
              </Link>
              <div className="truncate text-xs text-slate">
                {[p.nameEn, p.department, p.category].filter(Boolean).join(' · ')}
              </div>
            </div>
            <span className="flex shrink-0 gap-1.5 text-xs">
              {p.byRule ? <span className="rounded-chip bg-background px-2 py-0.5 text-slate">rule</span> : null}
              {p.override === true ? <span className="rounded-chip bg-teal-soft px-2 py-0.5 font-medium text-teal">added</span> : null}
              {p.override === false ? <span className="rounded-chip bg-danger-soft px-2 py-0.5 font-medium text-danger">taken out</span> : null}
            </span>
            <span className="flex shrink-0 gap-2">
              {p.override !== undefined ? (
                <ActionButton
                  variant="neutral"
                  size="sm"
                  disabled={mutation.isPending}
                  onClick={() => mutation.mutate({ goldProductId: p.goldProductId, included: null })}
                >
                  Undo
                </ActionButton>
              ) : null}
              {p.inCollection ? (
                <ActionButton
                  variant="reject"
                  size="sm"
                  disabled={mutation.isPending}
                  onClick={() => mutation.mutate({ goldProductId: p.goldProductId, included: false })}
                >
                  Take out
                </ActionButton>
              ) : (
                <ActionButton
                  variant="approve"
                  size="sm"
                  disabled={mutation.isPending}
                  onClick={() => mutation.mutate({ goldProductId: p.goldProductId, included: true })}
                >
                  Add
                </ActionButton>
              )}
            </span>
          </li>
        ))}
      </ul>
    </AdminDataList>
  );
};
