'use client';

import { FormBanner } from '@smetka/ui';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { useAuth } from '@/context/auth/useAuth.hook';
import { useDownloadAccountDataMutation, useResendVerificationMutation } from '@/api/queries/auth/auth.queries';
import { AccountShell } from '@/components/layouts/account-shell/account-shell.component';
import { ChangeEmailForm } from '@/components/forms/change-email-form/change-email-form.component';
import { ChangePasswordForm } from '@/components/forms/change-password-form/change-password-form.component';
import { DeleteAccountForm } from '@/components/forms/delete-account-form/delete-account-form.component';
import { RECEIPTS_ENABLED } from '@/utils/constants/features.constants';

import { ShoppingSettings } from './shopping-settings';

const Section = ({ title, text, children }: { title: string; text?: string; children: ReactNode }) => (
  <section className="rounded-card border border-line bg-surface p-5 sm:p-6">
    <h2 className="text-lg font-semibold text-foreground">{title}</h2>
    {text ? <p className="mt-1 text-sm leading-relaxed text-slate">{text}</p> : null}
    <div className="mt-4">{children}</div>
  </section>
);

const BUTTON_CLASS =
  'rounded-control border border-line px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-background focus-visible:outline-2 focus-visible:outline-teal disabled:opacity-50';

// /account: the address and whether it's confirmed, a new password, the
// account's data as a file, and deleting the account
export const AccountSettings = () => {
  const t = useTranslations('AccountSettings');
  const locale = useLocale() as 'mk' | 'en' | 'sq';
  const { user } = useAuth();
  const resend = useResendVerificationMutation();
  const download = useDownloadAccountDataMutation();

  return (
    <AccountShell title={t('title')}>
      <div className="flex max-w-2xl flex-col gap-6">
        <Section title={t('shopping')} text={t('shoppingHint')}>
          <ShoppingSettings />
        </Section>
        <Section title={t('emailTitle')}>
          <p className="text-sm text-foreground">
            {user?.email}{' '}
            <span className={`ml-1 rounded-chip px-2 py-0.5 text-xs font-medium ${user?.emailVerified ? 'bg-teal-soft text-teal' : 'bg-amber-soft text-foreground'}`}>
              {user?.emailVerified ? t('emailConfirmed') : t('emailNotConfirmed')}
            </span>
          </p>
          {user && !user.emailVerified ? (
            <div className="mt-4 flex flex-col gap-3">
              {resend.isSuccess ? <FormBanner tone="success">{t('confirmSent')}</FormBanner> : null}
              {resend.isError ? <FormBanner tone="error">{t('confirmFailed')}</FormBanner> : null}
              <div>
                <button type="button" className={BUTTON_CLASS} disabled={resend.isPending} onClick={() => resend.mutate({ locale })}>
                  {t('resendConfirm')}
                </button>
              </div>
            </div>
          ) : null}
          <div className="mt-6 border-t border-line pt-5">
            <h3 className="text-sm font-semibold text-foreground">{t('changeEmailTitle')}</h3>
            <p className="mt-1 mb-4 text-sm text-slate">{t('changeEmailText')}</p>
            <ChangeEmailForm />
          </div>
        </Section>

        <Section title={t('passwordTitle')} text={t('passwordText')}>
          <ChangePasswordForm />
        </Section>

        <Section title={t('dataTitle')} text={t(RECEIPTS_ENABLED ? 'dataText' : 'dataTextNoReceipts')}>
          {download.isError ? (
            <div className="mb-3">
              <FormBanner tone="error">{t('downloadFailed')}</FormBanner>
            </div>
          ) : null}
          <button type="button" className={BUTTON_CLASS} disabled={download.isPending} onClick={() => download.mutate()}>
            {t('download')}
          </button>
        </Section>

        <Section title={t('deleteTitle')} text={t(RECEIPTS_ENABLED ? 'deleteText' : 'deleteTextNoReceipts')}>
          <DeleteAccountForm />
        </Section>
      </div>
    </AccountShell>
  );
};
