'use client';

import { useState } from 'react';
import { ArrowRightIcon, ArrowTopRightOnSquareIcon, CheckIcon, ChevronDownIcon } from '@heroicons/react/24/outline';
import { NotificationKindEnum } from '@smetka/shared-types';
import { useLocale, useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { formatDay } from '@/utils/helpers/date.helpers';

import { splitNotification } from './notification-card.helpers';
import type { INotificationCardProps } from './notification-card.types';

// one inbox entry: day, title and text; tapping it unfolds "View product" /
// "View shopping list" and "Mark as read"
export const NotificationCard = ({ notification, isPanel, isPending, onRead }: INotificationCardProps) => {
  const t = useTranslations('Notifications');
  const locale = useLocale();
  const [isExpanded, setIsExpanded] = useState(false);
  const { name, price, text, status } = splitNotification(notification);
  const { day, read, target, kind } = notification;

  return (
    <li className={`relative transition-colors hover:bg-teal-soft/40 ${read ? '' : 'bg-teal-soft/20'}`}>
      {!read ? <span aria-hidden className="absolute inset-y-3 left-0 w-[3px] rounded-r-full bg-teal" /> : null}
      <div className="flex items-start gap-1 px-3 py-3 sm:px-4">
        <button
          type="button"
          aria-expanded={isExpanded}
          onClick={() => setIsExpanded(!isExpanded)}
          className="min-w-0 flex-1 rounded-control text-left focus-visible:outline-2 focus-visible:outline-teal"
        >
          <span className="mb-1.5 flex items-center gap-2 pr-8 text-xs text-slate">
            <time dateTime={day}>{formatDay(day, locale)}</time>
            <ChevronDownIcon aria-hidden className={`ml-auto size-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
          </span>
          <span className={`flex items-baseline justify-between gap-2 text-sm tracking-tight ${read ? 'font-medium' : 'font-semibold'}`}>
            <span className="min-w-0 break-words">{name}</span>
            {price ? <span className="shrink-0 font-bold tabular-nums">{price}</span> : null}
          </span>
          <span className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-sm whitespace-pre-line text-slate">
            <span>{text}</span>
            {status ? <span className="rounded-chip bg-teal-soft px-2 py-0.5 text-xs font-medium text-teal">{status}</span> : null}
          </span>
        </button>
        {!read ? (
          <button
            type="button"
            className="group absolute top-1.5 right-2 grid size-7 place-items-center rounded-full text-teal hover:bg-teal-soft"
            disabled={isPending}
            aria-label={`${t('mark')} · ${notification.title}`}
            title={t('mark')}
            onClick={onRead}
          >
            <span className="size-2 rounded-full bg-teal group-hover:hidden" />
            <CheckIcon className="hidden size-4 group-hover:block" />
          </button>
        ) : (
          <span className="absolute top-3 right-2 grid w-7 place-items-center text-slate" title={t('read')}>
            <CheckIcon aria-label={t('read')} className="size-4" />
          </span>
        )}
      </div>
      {isExpanded ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 pb-4 text-xs sm:px-4">
          <Link
            href={target}
            target={isPanel ? '_blank' : undefined}
            rel="noopener"
            onClick={() => {
              if (!read) onRead();
            }}
            className="inline-flex items-center gap-1.5 rounded-control bg-teal px-3 py-2 font-medium text-paper"
          >
            {kind === NotificationKindEnum.Weekly ? t('openList') : t('openProduct')}
            {isPanel ? (
              <>
                <ArrowTopRightOnSquareIcon aria-hidden className="size-4" />
                <span className="sr-only">{t('newTab')}</span>
              </>
            ) : (
              <ArrowRightIcon aria-hidden className="size-4" />
            )}
          </Link>
          {!read ? (
            <button type="button" disabled={isPending} className="flex items-center gap-1 py-2 font-medium text-teal hover:underline" onClick={onRead}>
              <CheckIcon aria-hidden className="size-4" />
              {t('mark')}
            </button>
          ) : null}
        </div>
      ) : null}
    </li>
  );
};
