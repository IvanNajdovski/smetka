import { useInfiniteQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/auth/useAuth.hook';
import { apiClient } from '@/api/api-client';

export const categories = ['available', 'cheaper', 'promotion', 'weekly'] as const;
export type Kind = (typeof categories)[number];
export type Alert = {
  id: string;
  day: string;
  title: string;
  body: string;
  target: string;
  kind: Kind;
  read: boolean;
};
type Feed = { items: Alert[]; unread: number; more: boolean };
export function useInbox(kind: Kind | 'all' = 'all', unread = false) {
  const { user, isAuthenticated } = useAuth();
  return useInfiniteQuery({
    queryKey: ['notifications', user?.id, 'feed', kind, unread],
    enabled: isAuthenticated && !!user,
    initialPageParam: '',
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams();
      if (pageParam) params.set('before', pageParam);
      if (kind !== 'all') params.set('kind', kind);
      if (unread) params.set('unread', '1');
      return apiClient.get<Feed>('/notifications' + (params.size ? '?' + params.toString() : ''));
    },
    getNextPageParam: (page) => (page.more ? page.items.at(-1)?.id : undefined),
    refetchInterval: 60000,
    staleTime: 15000,
  });
}

export function useUnreadCount() {
  return useInbox().data?.pages[0]?.unread ?? 0;
}
