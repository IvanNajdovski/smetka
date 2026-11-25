'use client';

import { Suspense } from 'react';

import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';
import { SilverAdminList } from '@/components/lists/silver-admin-list/silver-admin-list.component';

const SilverPage = () => (
  <AdminShell title="Silver" wide>
    <Suspense>
      <SilverAdminList />
    </Suspense>
  </AdminShell>
);

export default SilverPage;
