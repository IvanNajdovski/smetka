'use client';

import { FormBanner } from '@smetka/ui';

import { useGoldWarningsQuery } from '@/api/queries/admin/admin.queries';
import { AuditFindingCard } from '@/components/cards/audit-finding-card/audit-finding-card.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import type { IGoldWarningListProps } from './gold-warning-list.types';

// what the nightly audit thinks may be wrong with this product, newest
// first; nothing at all when it found nothing
export const GoldWarningList = ({ goldId }: IGoldWarningListProps) => {
  const { data, error } = useGoldWarningsQuery(goldId);

  if (error && !data) return <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(error, 'Could not load the warnings.')}</FormBanner>;
  if (!data?.items.length) return null;
  return (
    <section>
      <h2 className="mb-1 text-sm font-semibold text-foreground">Warnings · {data.total}</h2>
      <p className="mb-3 text-xs text-slate">
        Found by the nightly audit, newest first. Looks right: it never comes back. Fixed: press it after you corrected the product.
      </p>
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        {data.items.map((f) => (
          <AuditFindingCard key={f.id} finding={f} currentProductId={goldId} />
        ))}
      </div>
    </section>
  );
};
