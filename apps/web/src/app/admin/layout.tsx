'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

import { useAuth } from '@/context/auth/useAuth.hook';

import { UserRoleEnum } from '@smetka/shared-types';
import { Skeleton } from '@/components/indicators/skeleton/skeleton.component';

// No middleware.ts pattern exists anywhere in this app — a client-side
// guard here matches how Header already handles the pre-hydration /
// still-loading window, rather than introducing route-level middleware for
// a single admin section.
const AdminLayout = ({ children }: LayoutProps<'/admin'>) => {
  const router = useRouter();
  const { isHydrated, isUserLoading, isAuthenticated, user, accessToken } = useAuth();

  const isResolvingAuth = !isHydrated || (Boolean(accessToken) && isUserLoading);
  const isAdmin = isAuthenticated && user?.role === UserRoleEnum.Admin;

  useEffect(() => {
    if (!isResolvingAuth && !isAdmin) {
      router.push('/');
    }
  }, [isResolvingAuth, isAdmin, router]);

  if (isResolvingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Skeleton className="h-9 w-48" />
      </div>
    );
  }

  if (!isAdmin) {
    return null;
  }

  return <>{children}</>;
};

export default AdminLayout;
