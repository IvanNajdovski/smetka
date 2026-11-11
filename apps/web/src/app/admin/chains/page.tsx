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
        <h1 className="text-xl font-semibold text-foreground">Chains</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate">
          Every chain whose price lists are archived. Add a website, logo or cover image, and turn a chain
          off to hide its data in the app. Turning it off doesn&apos;t stop the ingest.
        </p>
      </div>

      {chainsQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Skeleton className="h-44 w-full rounded-lg" />
          <Skeleton className="h-44 w-full rounded-lg" />
          <Skeleton className="h-44 w-full rounded-lg" />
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
