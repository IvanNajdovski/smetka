'use client';

import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';
import { CollectionAdminList } from '@/components/lists/collection-admin-list/collection-admin-list.component';

const CollectionsPage = () => (
  <AdminShell title="Collections" wide>
    <CollectionAdminList />
  </AdminShell>
);

export default CollectionsPage;
