'use client';

import { Skeleton } from '@smetka/ui';

import { useAdminCollectionsQuery } from '@/api/queries/admin/admin-data.queries';
import { CollectionAdminCard } from '@/components/cards/collection-admin-card/collection-admin-card.component';

// Admin > Collections: every seasonal collection (a handful, all on one
// page), in season first. The rules live in services/api's
// landing/collections.constants.ts; corrections are made per product.
export const CollectionAdminList = () => {
  const { data, isLoading, isError } = useAdminCollectionsQuery();

  return (
    <div>
      <h1 className="text-xl font-semibold">Collections</h1>
      <p className="mt-1 max-w-3xl text-sm text-slate">
        Seasonal collections on the public site (home &quot;In season&quot; strip, header link, /collections). A rule in the API
        picks each one&apos;s products; open one to add a product the rule missed or take out one it got wrong. Counts are released
        products with a photo and a price today.
      </p>
      {isLoading ? (
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-56" />
          ))}
        </div>
      ) : isError ? (
        <p className="mt-4 text-danger">Couldn&apos;t load the collections.</p>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data?.map((c) => <CollectionAdminCard key={c.slug} collection={c} />)}
        </div>
      )}
    </div>
  );
};
