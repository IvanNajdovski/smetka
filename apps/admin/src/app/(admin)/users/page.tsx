'use client';

import { Suspense } from 'react';

import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';
import { UserAdminList } from '@/components/lists/user-admin-list/user-admin-list.component';

const UsersPage = () => (
  <AdminShell title="Users" wide>
    <Suspense>
      <UserAdminList />
    </Suspense>
  </AdminShell>
);

export default UsersPage;
