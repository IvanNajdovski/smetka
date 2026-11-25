'use client';

import { Suspense } from 'react';

import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';
import { ChainAdminList } from '@/components/lists/chain-admin-list/chain-admin-list.component';

const ChainsPage = () => (
  <AdminShell title="Chains" wide>
    <Suspense>
      <ChainAdminList />
    </Suspense>
  </AdminShell>
);

export default ChainsPage;
