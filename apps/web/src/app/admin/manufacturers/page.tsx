'use client';

import { Suspense } from 'react';

import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';
import { ManufacturerAdminList } from '@/components/lists/manufacturer-admin-list/manufacturer-admin-list.component';

const ManufacturersPage = () => (
  <AdminShell title="Manufacturers" wide>
    <Suspense>
      <ManufacturerAdminList />
    </Suspense>
  </AdminShell>
);

export default ManufacturersPage;
