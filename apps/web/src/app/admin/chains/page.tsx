'use client';

import { useChainsQuery } from '@/api/queries/admin/admin.queries';

import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';
import { ChainAdminCard } from '@/components/cards/chain-admin-card/chain-admin-card.component';
import { Skeleton } from '@/components/indicators/skeleton/skeleton.component';

const ChainsPage = () => {
  const chainsQuery = useChainsQuery();

  return (
    <AdminShell title="Chains" wide>
      <div className="mb-6">
        <h1 className="text-lg font-semibold text-foreground">Chains</h1>
        <p className="mt-1 text-sm text-slate">
          Every retail chain services/ingest archives price lists for. Add a website/logo/image by hand,
          same as the Brands page, and toggle a chain off to stop surfacing its data in the app — this
          doesn&apos;t stop the ingest pipeline itself from archiving/parsing that chain.
        </p>
      </div>

      {chainsQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : chainsQuery.data && chainsQuery.data.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {chainsQuery.data.map((chain) => (
            <ChainAdminCard key={chain.id} chain={chain} />
          ))}
        </div>
      ) : (
        <p className="text-sm text-slate">No chains found.</p>
      )}
    </AdminShell>
  );
};

export default ChainsPage;
