'use client';

import { FormBanner } from '@smetka/ui';

import { useResolveTaxNumberMutation } from '@/api/queries/admin/admin.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import { taxNumberDoubts, taxNumberKey } from './tax-number-card.helpers';
import type { ITaxNumberCardProps } from './tax-number-card.types';

// A tax number read on receipts whose chain the printed shop name gave: the
// company name above it, how often and with what evidence, and Approve
// (receipts find the chain by this number) or Reject (never asked again).
export const TaxNumberCard = ({ item, onResolved }: ITaxNumberCardProps) => {
  const resolveMutation = useResolveTaxNumberMutation();
  const doubts = taxNumberDoubts(item);
  const resolve = (decision: 'approve' | 'reject') =>
    resolveMutation.mutate(
      { taxNumber: item.taxNumber, chainId: item.chainId, decision },
      { onSuccess: () => onResolved(taxNumberKey(item)) },
    );

  return (
    <div className="rounded-lg border border-line bg-surface p-4 text-sm">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <span className="font-medium text-foreground">{item.chainName}</span>
        <span className="font-mono text-foreground">{item.taxNumber}</span>
        <a
          href={`https://www.google.com/search?q=${encodeURIComponent(`"${item.taxNumber}"`)}`}
          target="_blank"
          rel="noreferrer"
          className="text-xs text-teal underline-offset-2 hover:underline"
        >
          Search online ↗
        </a>
      </div>
      <p className="mt-2 text-ink-2">Printed name: {item.headers.length ? item.headers.join(' · ') : 'not read'}</p>
      <p className="mt-1 text-xs text-slate">
        {item.registers} cash {item.registers === 1 ? 'register' : 'registers'} · {item.matchedItems} matching{' '}
        {item.matchedItems === 1 ? 'item' : 'items'} · check digit fits
      </p>
      {doubts.length ? (
        <ul className="mt-2 space-y-0.5 text-xs text-amber">
          {doubts.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      ) : null}
      <div className="mt-3 flex gap-2">
        <ActionButton variant="approve" size="sm" onClick={() => resolve('approve')} disabled={resolveMutation.isPending}>
          Approve
        </ActionButton>
        <ActionButton variant="reject" size="sm" onClick={() => resolve('reject')} disabled={resolveMutation.isPending}>
          Reject
        </ActionButton>
      </div>
      {resolveMutation.error ? (
        <div className="mt-3">
          <FormBanner tone="error">
            {ErrorHelpers.getApiErrorMessage(resolveMutation.error, 'Something went wrong. Try again.')}
          </FormBanner>
        </div>
      ) : null}
    </div>
  );
};
