'use client';

import { FormBanner, Skeleton } from '@smetka/ui';

import { useDeleteTrafficBlockMutation, useTrafficBlocksQuery } from '@/api/queries/traffic/traffic.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

const day = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// active blocks, newest first; the public API reads them once a minute
export const TrafficBlockList = () => {
  const { data, isLoading } = useTrafficBlocksQuery();
  const remove = useDeleteTrafficBlockMutation();

  return (
    <section aria-label="Blocked now">
      <h2 className="mb-1 text-base font-semibold text-foreground">Blocked now</h2>
      <p className="mb-3 text-sm text-slate">
        A block covers the API, within a minute. To stop someone reading the pages too, block the address in{' '}
        <a href="https://dash.cloudflare.com/" target="_blank" rel="noreferrer" className="text-teal underline">
          Cloudflare
        </a>{' '}
        (Security → WAF → Tools).
      </p>
      {remove.error ? (
        <div className="mb-3">
          <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(remove.error, 'Could not unblock. Try again.')}</FormBanner>
        </div>
      ) : null}
      {isLoading ? <Skeleton className="h-24 w-full" /> : null}
      {data && !data.length ? <p className="text-sm text-slate">Nobody is blocked.</p> : null}
      <ul className="flex flex-col gap-2">
        {data?.map((b) => (
          <li key={b.id} className="flex items-start justify-between gap-3 rounded-lg border border-line bg-surface p-3 text-sm">
            <div className="min-w-0">
              <p className="font-medium break-all text-foreground">{b.visitor}</p>
              <p className="text-xs break-all text-ink-2">{b.userAgent === null ? 'Everyone on this address' : `Only: ${b.userAgent || '(no browser name)'}`}</p>
              <p className="text-xs text-slate">
                {b.expiresAt ? `until ${day(b.expiresAt)}` : 'until unblocked'}
                {b.note ? ` · ${b.note}` : ''}
              </p>
            </div>
            <ActionButton size="sm" variant="neutral" disabled={remove.isPending} onClick={() => remove.mutate(b.id)}>
              Unblock
            </ActionButton>
          </li>
        ))}
      </ul>
    </section>
  );
};
