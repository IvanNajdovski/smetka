'use client';

import { HeartIcon as HeartOutlineIcon } from '@heroicons/react/24/outline';
import { HeartIcon as HeartSolidIcon } from '@heroicons/react/24/solid';

import { useTranslations } from 'next-intl';

import { useToggleFollowMutation, useWatchlistIdsQuery } from '@/api/queries/watchlist/watchlist.queries';
import { useAuth } from '@/context/auth/useAuth.hook';

import type { IFollowButtonProps } from './follow-button.types';

// the heart on a product card's photo: adds the product to the user's
// watchlist (price alerts follow it) or takes it off. Logged-in users only;
// visitors see no heart.
export const FollowButton = ({ goldProductId, name, tone = 'photo', className = '' }: IFollowButtonProps) => {
  const t = useTranslations('Follow');
  const { isAuthenticated, isHydrated } = useAuth();
  const { data: ids } = useWatchlistIdsQuery(isAuthenticated);
  const { mutate } = useToggleFollowMutation();

  const isFollowed = ids?.includes(goldProductId) ?? false;
  const Icon = isFollowed ? HeartSolidIcon : HeartOutlineIcon;

  if (!isHydrated || !isAuthenticated) return null;

  return (
    <button
      type="button"
      aria-pressed={isFollowed}
      aria-label={isFollowed ? t('stop', { name }) : t('start', { name })}
      title={isFollowed ? t('following') : t('follow')}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        mutate({ goldProductId, follow: !isFollowed });
      }}
      className={`flex size-8 items-center justify-center rounded-control transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal ${
        tone === 'plain'
          ? isFollowed
            ? 'text-teal hover:bg-teal-soft'
            : 'text-slate hover:bg-teal-soft hover:text-teal'
          : isFollowed
            ? 'bg-teal text-paper hover:opacity-90'
            : 'bg-ink/30 text-paper hover:bg-ink/50'
      } ${className}`}
    >
      <Icon aria-hidden className="size-5" />
    </button>
  );
};
