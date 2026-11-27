'use client';

import { Suspense } from 'react';

import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';
import { ReportAdminList } from '@/components/lists/report-admin-list/report-admin-list.component';

const ReportsPage = () => (
  <AdminShell title="Reports">
    <Suspense>
      <ReportAdminList />
    </Suspense>
  </AdminShell>
);

export default ReportsPage;
