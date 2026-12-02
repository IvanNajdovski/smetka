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
      className={`flex size-8 items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal ${
        tone === 'plain'
          ? isFollowed
            ? 'rounded-control text-teal hover:bg-teal-soft'
            : 'rounded-control text-slate hover:bg-teal-soft hover:text-teal'
          : tone === 'card'
            ? isFollowed
              ? 'rounded-control text-teal hover:bg-teal-soft sm:rounded-full sm:bg-teal sm:text-paper sm:shadow-md sm:shadow-ink/20 sm:hover:bg-teal sm:hover:opacity-90'
              : 'rounded-control text-slate hover:bg-teal-soft hover:text-teal sm:rounded-full sm:bg-surface/95 sm:text-ink-2 sm:shadow-md sm:shadow-ink/20 sm:hover:bg-surface sm:hover:text-teal'
            : isFollowed
              ? 'rounded-full bg-teal text-paper shadow-md shadow-ink/20 hover:opacity-90'
              : 'rounded-full bg-surface/95 text-ink-2 shadow-md shadow-ink/20 hover:bg-surface hover:text-teal'
      } ${className}`}
    >
      <Icon aria-hidden className="size-5" />
    </button>
  );
};
