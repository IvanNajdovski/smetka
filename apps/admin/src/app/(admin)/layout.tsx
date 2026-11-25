'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

import { useAuth } from '@/context/auth/useAuth.hook';

import { UserRoleEnum } from '@smetka/shared-types';
import { Skeleton } from '@smetka/ui';

// Every page except /login sits in this group: admins only, anyone else
// goes to /login. A client-side guard (the token lives in localStorage);
// the API checks the role on every admin route anyway.
const AdminLayout = ({ children }: LayoutProps<'/'>) => {
  const router = useRouter();
  const { isHydrated, isUserLoading, isAuthenticated, user, accessToken } = useAuth();

  const isResolvingAuth = !isHydrated || (Boolean(accessToken) && isUserLoading);
  const isAdmin = isAuthenticated && user?.role === UserRoleEnum.Admin;

  useEffect(() => {
    if (!isResolvingAuth && !isAdmin) {
      router.replace('/login');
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
