'use client';

import { Skeleton } from '@smetka/ui';

import { useTrafficRoutesQuery } from '@/api/queries/traffic/traffic.queries';
import { useAdminListParams } from '@/hooks/use-admin-list-params/use-admin-list-params.hook';

import { rangeOf } from '../traffic-visitor-list/traffic-visitor-list.constants';

// the public API's busiest routes over the range picked above
export const TrafficRouteList = () => {
  const params = useAdminListParams();
  const { data, isLoading } = useTrafficRoutesQuery({ days: rangeOf(params.get('days')) });

  return (
    <section aria-label="Busiest routes">
      <h2 className="mb-3 text-base font-semibold text-foreground">Busiest routes</h2>
      {isLoading ? <Skeleton className="h-24 w-full" /> : null}
      {data && !data.length ? <p className="text-sm text-slate">No requests yet.</p> : null}
      {data?.length ? (
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-slate">
            <tr>
              <th className="py-1.5 font-medium">Route</th>
              <th className="py-1.5 pl-3 text-right font-medium">Requests</th>
              <th className="py-1.5 pl-3 text-right font-medium">Refused</th>
            </tr>
          </thead>
          <tbody>
            {data.map((r) => (
              <tr key={r.route} className="border-t border-line">
                <td className="py-1.5 break-all text-foreground">{r.route}</td>
                <td className="py-1.5 pl-3 text-right text-ink-2 tabular-nums">{r.requests.toLocaleString()}</td>
                <td className={`py-1.5 pl-3 text-right tabular-nums ${r.refused ? 'text-danger' : 'text-slate'}`}>{r.refused.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </section>
  );
};
