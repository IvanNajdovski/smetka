'use client';

import { FormBanner } from '@smetka/ui';

import { useTrafficVisitorsQuery } from '@/api/queries/traffic/traffic.queries';
import { useAdminListParams } from '@/hooks/use-admin-list-params/use-admin-list-params.hook';
import { TrafficVisitorCard } from '@/components/cards/traffic-visitor-card/traffic-visitor-card.component';
import { BaseSelect } from '@/components/inputs/base-select/base-select.component';
import { AdminDataList } from '@/components/layouts/admin-data-list/admin-data-list.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import { rangeOf, TRAFFIC_FILTERS, TRAFFIC_PAGE_SIZE, TRAFFIC_RANGES, TRAFFIC_SORTS } from './traffic-visitor-list.constants';

// who uses the public API most; the range (`days`) is in the URL, where
// traffic-route-list reads it too
export const TrafficVisitorList = () => {
  const params = useAdminListParams();
  const days = rangeOf(params.get('days'));
  const sort = TRAFFIC_SORTS.find((s) => s.value === params.get('sort'))?.value ?? 'listing';
  const visitorsQuery = useTrafficVisitorsQuery({
    search: params.query,
    filter: params.filter,
    days,
    sort,
    limit: TRAFFIC_PAGE_SIZE,
    offset: params.page * TRAFFIC_PAGE_SIZE,
  });
  const data = visitorsQuery.data;

  if (visitorsQuery.isError && !data) {
    return (
      <div className="mb-8">
        <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(visitorsQuery.error, 'Could not load the traffic. Is migration 0123 applied?')}</FormBanner>
      </div>
    );
  }

  return (
    <AdminDataList
      title="Traffic"
      description="Visitors of the public API, saved once a minute and kept 30 days. Pages read as HTML are not counted. One address can be many people: check the browsers before blocking."
      searchPlaceholder="Search by IP or browser…"
      filters={TRAFFIC_FILTERS}
      filterCounts={data?.filterCounts}
      params={params}
      total={data?.total}
      pageSize={TRAFFIC_PAGE_SIZE}
      isLoading={visitorsQuery.isLoading}
      isFetching={visitorsQuery.isPlaceholderData}
      isEmpty={!data?.items.length}
      toolbar={
        <>
          <div className="w-40">
            <BaseSelect aria-label="Days" options={TRAFFIC_RANGES} value={String(days)} onChange={(e) => params.set('days', e.target.value)} />
          </div>
          <div className="w-52">
            <BaseSelect aria-label="Order" options={TRAFFIC_SORTS} value={sort} onChange={(e) => params.set('sort', e.target.value)} />
          </div>
        </>
      }
    >
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        {data?.items.map((visitor) => <TrafficVisitorCard key={visitor.visitor} visitor={visitor} />)}
      </div>
    </AdminDataList>
  );
};
