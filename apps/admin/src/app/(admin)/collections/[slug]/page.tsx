'use client';

import { Suspense } from 'react';
import { useParams } from 'next/navigation';

import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';
import { CollectionProductAdminList } from '@/components/lists/collection-product-admin-list/collection-product-admin-list.component';

const CollectionProductsPage = () => {
  const { slug } = useParams<{ slug: string }>();
  return (
    <AdminShell title="Collections" wide>
      <Suspense>
        <CollectionProductAdminList slug={slug} />
      </Suspense>
    </AdminShell>
  );
};

export default CollectionProductsPage;
