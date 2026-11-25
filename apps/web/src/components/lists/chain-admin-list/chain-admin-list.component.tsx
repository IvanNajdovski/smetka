'use client';


import { ChainAdminFilterEnum } from '@smetka/shared-types';

import { useChainsPageQuery } from '@/api/queries/admin/admin-data.queries';
import { useAdminListParams } from '@/hooks/use-admin-list-params/use-admin-list-params.hook';
import { AdminDataList } from '@/components/layouts/admin-data-list/admin-data-list.component';
import type { IAdminListViewProps } from '@/components/layouts/admin-data-list/admin-data-list.types';
import { withFixedFilter } from '@/utils/helpers/admin-data.helpers';
import { ChainAdminCard } from '@/components/cards/chain-admin-card/chain-admin-card.component';

const PAGE_SIZE = 30;
const FILTERS = [
  { key: ChainAdminFilterEnum.Unreleased, label: 'No released products' },
  { key: ChainAdminFilterEnum.Disabled, label: 'Turned off' },
  { key: ChainAdminFilterEnum.NoLogo, label: 'No logo' },
  { key: ChainAdminFilterEnum.NoImage, label: 'No cover image' },
];

export const ChainAdminList = ({ fixedFilter, title, description }: IAdminListViewProps) => {
  const params = useAdminListParams();
  const chainsQuery = useChainsPageQuery({ search: params.query, filter: withFixedFilter(params.filter, fixedFilter), limit: PAGE_SIZE, offset: params.page * PAGE_SIZE });
  const data = chainsQuery.data;

  return (
    <AdminDataList
      title={title ?? 'Chains'}
      description={
        description ??
        "Every chain whose price lists are archived. Add a website, logo or cover image, and turn a chain off to hide its data in the app. Turning it off doesn't stop the ingest."
      }
      searchPlaceholder="Search chains…"
      filters={FILTERS.filter((f) => f.key !== fixedFilter)}
      filterCounts={data?.filterCounts}
      params={params}
      total={data?.total}
      pageSize={PAGE_SIZE}
      isLoading={chainsQuery.isLoading}
      isFetching={chainsQuery.isPlaceholderData}
      isEmpty={!data?.items.length}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {data?.items.map((chain) => <ChainAdminCard key={chain.id} chain={chain} />)}
      </div>
    </AdminDataList>
  );
};
