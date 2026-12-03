import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';
import { useTranslations } from 'use-intl';

import { useToggleFollowMutation, useWatchlistIdsQuery } from '@/api/queries/watchlist/watchlist.queries';
import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';
import { useAuth } from '@/context/auth/useAuth.hook';
import { usePush } from '@/context/push/usePush.hook';

import type { IFollowButtonProps } from './follow-button.types';

// Follow (the site's heart): a followed product shows in My products and,
// with step 6, sends a notification when it gets cheaper. Signed out, it
// opens sign-in.
export const FollowButton = ({ goldProductId }: IFollowButtonProps) => {
  const { isAuthenticated } = useAuth();
  const { askOnce } = usePush();
  const t = useTranslations('Follow');
  const idsQuery = useWatchlistIdsQuery(isAuthenticated);
  const toggleMutation = useToggleFollowMutation();

  const isFollowing = idsQuery.data?.includes(goldProductId) ?? false;

  const handlePress = () => {
    if (!isAuthenticated) return router.push('/login');
    toggleMutation.mutate({ goldProductId, follow: !isFollowing });
    // the first follow asks for notifications (a followed product's price drops)
    if (!isFollowing) void askOnce();
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: isFollowing }}
      onPress={handlePress}
      className={`flex-row items-center justify-center gap-2 rounded-control border px-4 py-3.5 ${isFollowing ? 'border-teal' : 'border-line active:bg-surface'}`}
    >
      <AppIcon name={isFollowing ? AppIconEnum.HeartSolid : AppIconEnum.Heart} token={isFollowing ? 'teal' : 'foreground'} size={20} />
      <Text className={`text-base font-medium ${isFollowing ? 'text-teal' : 'text-foreground'}`}>
        {isFollowing ? t('following') : t('follow')}
      </Text>
    </Pressable>
  );
};
