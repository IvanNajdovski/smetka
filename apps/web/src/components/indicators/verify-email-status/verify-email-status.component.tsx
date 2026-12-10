'use client';

import { FormBanner, Skeleton } from '@smetka/ui';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';

import { Link } from '@/i18n/navigation';
import { useVerifyEmailMutation } from '@/api/queries/auth/auth.queries';

// /verify-email?token=…: confirms the address as soon as the page opens and
// says how it went
export const VerifyEmailStatus = () => {
  const t = useTranslations('Auth');
  const token = useSearchParams().get('token') ?? '';
  const mutation = useVerifyEmailMutation();
  const { mutate } = mutation;
  // once per page, even when React runs effects twice in development
  const sent = useRef(false);

  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;
    mutate({ token });
  }, [token, mutate]);

  if (token && (mutation.isIdle || mutation.isPending)) return <Skeleton className="h-12 w-full" />;

  return (
    <div className="flex flex-col gap-4">
      {mutation.isSuccess ? (
        <FormBanner tone="success">{t('verifyDone')}</FormBanner>
      ) : (
        <FormBanner tone="error">{t('verifyFailed')}</FormBanner>
      )}
      <Link href="/" className="text-sm font-medium text-teal hover:underline focus-visible:outline-2 focus-visible:outline-teal">
        {t('backToSite')}
      </Link>
    </div>
  );
};
