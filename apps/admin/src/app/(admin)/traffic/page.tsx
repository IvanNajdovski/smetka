'use client';

import { Suspense } from 'react';

import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';
import { TrafficBlockList } from '@/components/lists/traffic-block-list/traffic-block-list.component';
import { TrafficRouteList } from '@/components/lists/traffic-route-list/traffic-route-list.component';
import { TrafficVisitorList } from '@/components/lists/traffic-visitor-list/traffic-visitor-list.component';

const TrafficPage = () => (
  <AdminShell title="Traffic" wide>
    <Suspense>
      <TrafficVisitorList />
      <div className="grid gap-8 pb-10 xl:grid-cols-2">
        <TrafficBlockList />
        <TrafficRouteList />
      </div>
    </Suspense>
  </AdminShell>
);

export default TrafficPage;
