'use client';

import Link from 'next/link';

import {
  useMergeProductsMutation,
  useResolveAuditFindingMutation,
} from '@/api/queries/admin/admin.queries';

import { AUDIT_LIKELY_SCORE } from '@smetka/shared-types';
import type { IGoldProductWithMembers } from '@smetka/shared-types';
import { WarningTag } from '@/components/indicators/warning-tag/warning-tag.component';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@smetka/ui';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import { sizeLabel } from '../duplicate-pair-card/duplicate-pair-card.helpers';
import { AUDIT_KIND_HINTS, AUDIT_PAIR_KINDS } from './audit-finding-card.constants';
import { evidenceLines, flaggedChains, priceGap } from './audit-finding-card.helpers';
import type { IAuditFindingCardProps } from './audit-finding-card.types';

// One open finding of the nightly gold audit (services/ingest/
// audit_gold_findings.py): what it saw, in words, above the product(s) with
// every listing, the listings it points at marked in amber, and each price's
// distance from the others' median. "Looks right"
// records that a person checked it, so it never comes back. A wrong match is
// fixed on the product's page (Split the odd listings off), then "Fixed". A
// duplicate pair merges here, into the product with more listings.
export const AuditFindingCard = ({ finding, onResolved, currentProductId }: IAuditFindingCardProps) => {
  const resolve = useResolveAuditFindingMutation();
  const merge = useMergeProductsMutation();

  const busy = resolve.isPending || merge.isPending;
  const error = resolve.error ?? merge.error;
  const flagged = flaggedChains(finding);
  const products = [finding.product, finding.other].filter((p): p is IGoldProductWithMembers => p !== null);
  const isPair = AUDIT_PAIR_KINDS.includes(finding.kind) && products.length === 2;
  const [keeper, dropped] = [...products].sort(
    (a, b) => Number(b.id === currentProductId) - Number(a.id === currentProductId) || b.memberCount - a.memberCount,
  );
  // its own box stays when the odd listing is in it
  const shown = isPair ? products.filter((p) => p.id !== currentProductId) : products;

  const settle = (status: 'correct' | 'fixed') =>
    resolve.mutate({ id: finding.id, body: { status } }, { onSuccess: () => onResolved?.(finding.id) });

  const mergePair = () => {
    if (!keeper || !dropped) return;
    merge.mutate({ keeperProductId: keeper.id, memberProductIds: [keeper.id, dropped.id] }, { onSuccess: () => settle('fixed') });
  };

  const gaps = new Map(products.flatMap((p) => p.members.map((m) => [m.id, priceGap(p.members, m.id)] as const)));

  return (
    <div className="rounded-lg border border-line bg-surface p-4 text-sm">
      <div className="flex flex-wrap items-baseline gap-2">
        <WarningTag kind={finding.kind} score={finding.score} />
        <span className="text-xs text-slate">
          {finding.score >= AUDIT_LIKELY_SCORE ? 'likely wrong' : 'worth a look'} · score {finding.score.toFixed(1)} · since {finding.firstSeenDay} · last seen {finding.lastSeenDay}
        </span>
      </div>
      <ul className="mt-2 space-y-0.5 text-xs text-ink-2">
        {evidenceLines(finding).map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>
      {AUDIT_KIND_HINTS[finding.kind] ? <p className="mt-2 text-xs text-slate">{AUDIT_KIND_HINTS[finding.kind]}</p> : null}

      <div className={`mt-3 grid gap-4 ${shown.length > 1 ? 'md:grid-cols-2' : ''}`}>
        {shown.map((g) => (
          <div key={g.id} className="min-w-0 rounded-control border border-line p-3">
            <Link href={`/gold/${g.id}`} className="font-medium text-foreground hover:text-teal hover:underline">
              {g.canonicalName}
            </Link>
            <div className="mt-1 text-xs text-slate">
              {g.brand ?? 'no brand'} · {sizeLabel(g)} · {g.status} · {g.memberCount} listings
            </div>
            <ul className="mt-2 space-y-1 text-xs">
              {g.members.map((m) => {
                const odd = flagged.has(m.chainSlug);
                return (
                  <li key={m.id} className="grid grid-cols-[4.5rem_1fr_auto] gap-2">
                    <span className={`font-mono uppercase ${odd ? 'font-semibold text-amber' : 'text-slate'}`}>{m.chainSlug}</span>
                    <span className={odd ? 'text-foreground' : 'text-ink-2'}>{m.rawString}</span>
                    <span className="whitespace-nowrap text-right text-slate">
                      {m.price ? `${m.price} ден` : ''}
                      {gaps.get(m.id) ? <span className={odd ? 'font-medium text-amber' : ''}> {gaps.get(m.id)}</span> : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      {error ? (
        <div className="mt-3">
          <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(error, 'Something went wrong — try again.')}</FormBanner>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-3">
        <ActionButton variant="approve" onClick={() => settle('correct')} disabled={busy} loading={resolve.isPending && !merge.isPending}>
          Looks right
        </ActionButton>
        {isPair ? (
          <ActionButton variant="primary" onClick={mergePair} disabled={busy} loading={merge.isPending}>
            {currentProductId ? 'Merge it into this product' : `Merge into the one with ${keeper?.memberCount} listings`}
          </ActionButton>
        ) : null}
        <ActionButton variant="neutral" onClick={() => settle('fixed')} disabled={busy}>
          Fixed
        </ActionButton>
      </div>
    </div>
  );
};
