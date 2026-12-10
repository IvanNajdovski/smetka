'use client';

import { AdminUserFilterEnum } from '@smetka/shared-types';

import { useAuth } from '@/context/auth/useAuth.hook';
import { useUsersPageQuery } from '@/api/queries/admin/admin-data.queries';
import { useAdminListParams } from '@/hooks/use-admin-list-params/use-admin-list-params.hook';
import { AdminDataList } from '@/components/layouts/admin-data-list/admin-data-list.component';
import { UserAdminCard } from '@/components/cards/user-admin-card/user-admin-card.component';

const PAGE_SIZE = 30;
const FILTERS = [
  { key: AdminUserFilterEnum.Admin, label: 'Admins' },
  { key: AdminUserFilterEnum.Disabled, label: 'Disabled' },
  { key: AdminUserFilterEnum.Unverified, label: 'Email not confirmed' },
];

export const UserAdminList = () => {
  const params = useAdminListParams();
  const { user: me } = useAuth();
  const usersQuery = useUsersPageQuery({ search: params.query, filter: params.filter, limit: PAGE_SIZE, offset: params.page * PAGE_SIZE });
  const data = usersQuery.data;

  return (
    <AdminDataList
      title="Users"
      description="People's accounts, newest first. Disable an account to sign it out and stop it logging in (its data stays); delete removes it with its lists, followed products and receipts."
      searchPlaceholder="Search by email…"
      filters={FILTERS}
      filterCounts={data?.filterCounts}
      params={params}
      total={data?.total}
      pageSize={PAGE_SIZE}
      isLoading={usersQuery.isLoading}
      isFetching={usersQuery.isPlaceholderData}
      isEmpty={!data?.items.length}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {data?.items.map((user) => <UserAdminCard key={user.id} user={user} isSelf={user.id === me?.id} />)}
      </div>
    </AdminDataList>
  );
};
