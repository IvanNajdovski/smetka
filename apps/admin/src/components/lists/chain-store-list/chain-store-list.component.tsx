'use client';

import Link from 'next/link';

import { ChainStoreFilterEnum } from '@smetka/shared-types';

import { useChainStoresQuery } from '@/api/queries/admin/admin-data.queries';
import { useAdminListParams } from '@/hooks/use-admin-list-params/use-admin-list-params.hook';
import { AdminDataList } from '@/components/layouts/admin-data-list/admin-data-list.component';
import { ChainStoreCard } from '@/components/cards/chain-store-card/chain-store-card.component';

const PAGE_SIZE = 40;
const FILTERS = [
  { key: ChainStoreFilterEnum.Differ, label: 'Chain and Google differ' },
  { key: ChainStoreFilterEnum.OneSource, label: 'One source only' },
  { key: ChainStoreFilterEnum.NoHours, label: 'No hours' },
  { key: ChainStoreFilterEnum.Closed, label: 'Closed' },
];

// A chain's stores (the Chains page's "Stores"), by town: hours, open now,
// and the status a person can set. Paged in SQL like every admin list.
export const ChainStoreList = ({ slug }: { slug: string }) => {
  const params = useAdminListParams();
  const query = useChainStoresQuery(slug, { search: params.query, filter: params.filter, limit: PAGE_SIZE, offset: params.page * PAGE_SIZE });
  const data = query.data;
  const chainName = data?.items[0]?.chainName ?? slug;

  return (
    <AdminDataList
      title={`${chainName} stores`}
      description={
        <>
          <Link href="/chains" className="text-teal hover:underline">
            ← Chains
          </Link>
          {' · '}
          Opening hours and open / closed per store. The dot is now in Skopje, from your hours, else the chain’s, else
          Google’s. A status you pick sticks (the Google scripts leave it alone); permanently closed stores are hidden on the
          site.
        </>
      }
      searchPlaceholder="Search by name, street or town…"
      filters={FILTERS}
      filterCounts={data?.filterCounts}
      params={params}
      total={data?.total}
      pageSize={PAGE_SIZE}
      isLoading={query.isLoading}
      isFetching={query.isPlaceholderData}
      isEmpty={!data?.items.length}
    >
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {data?.items.map((s) => <ChainStoreCard key={s.storeId} store={s} />)}
      </div>
    </AdminDataList>
  );
};
