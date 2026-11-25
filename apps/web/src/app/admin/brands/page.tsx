'use client';

import { Suspense } from 'react';

import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';
import { BrandAdminList } from '@/components/lists/brand-admin-list/brand-admin-list.component';

const BrandsPage = () => (
  <AdminShell title="Brands" wide>
    <Suspense>
      <BrandAdminList />
    </Suspense>
  </AdminShell>
);

export default BrandsPage;
