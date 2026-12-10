'use client';

import { Suspense } from 'react';

import { useParams } from 'next/navigation';

import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';
import { ChainStoreList } from '@/components/lists/chain-store-list/chain-store-list.component';

// one chain's stores: opening hours, open now, open/closed status
const ChainStoresPage = () => {
  const { slug } = useParams<{ slug: string }>();
  return (
    <AdminShell title="Chain stores" wide>
      <Suspense>
        <ChainStoreList slug={slug} />
      </Suspense>
    </AdminShell>
  );
};

export default ChainStoresPage;
