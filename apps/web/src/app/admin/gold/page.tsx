'use client';

import { Suspense } from 'react';

import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';
import { GoldAdminList } from '@/components/lists/gold-admin-list/gold-admin-list.component';

const GoldPage = () => (
  <AdminShell title="Gold" wide>
    <Suspense>
      <GoldAdminList />
    </Suspense>
  </AdminShell>
);

export default GoldPage;
