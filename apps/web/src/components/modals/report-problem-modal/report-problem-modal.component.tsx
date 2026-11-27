'use client';

import { useState } from 'react';
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle, Field, Label, Select, Textarea } from '@headlessui/react';
import { XMarkIcon } from '@heroicons/react/20/solid';
import { CheckCircleIcon } from '@heroicons/react/24/outline';
import { useLocale, useTranslations } from 'next-intl';
import { FilterChip, FormBanner } from '@smetka/ui';
import { ApiError } from '@smetka/api-client';

import { useReportProblemMutation } from '@/api/queries/reports/reports.queries';
import { AnalyticsServices } from '@/utils/services/analytics.services';
import { AnalyticsEventEnum } from '@/utils/constants/analytics.constants';

import { CHAIN_REASONS, MESSAGE_MAX, REASONS } from './report-problem-modal.constants';
import type { IReportProblemModalProps } from './report-problem-modal.types';

// "Report a problem" for a product or a brand: tick what's wrong (one or
// more), for a price or chain problem pick the chain, add a note. No account;
// the hidden "website" field catches bots.
// Rendered by ModalRenderer only while open (openModal(ModalTypeEnum.ReportProblem, ...)).
export const ReportProblemModal = ({ config, onClose }: IReportProblemModalProps) => {
  const { target, id, name, chains = [] } = config;
  const t = useTranslations('ReportProblem');
  const locale = useLocale();
  const mutation = useReportProblemMutation();

  const [reasons, setReasons] = useState<string[]>([]);
  const [chainId, setChainId] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState('');

  const askChain = chains.length > 0 && reasons.some((r) => CHAIN_REASONS.includes(r));
  const tooMany = mutation.error instanceof ApiError && mutation.error.status === 429;

  const toggle = (reason: string, on: boolean) =>
    setReasons((current) => (on ? [...current, reason] : current.filter((r) => r !== reason)));

  const close = onClose;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!reasons.length) return;
    const sent = { onSuccess: () => AnalyticsServices.track(AnalyticsEventEnum.ReportProblem, { target }) };
    const common = { message: message.trim() || undefined, locale: locale as 'mk' | 'en' | 'sq', website: website || undefined };
    if (target === 'product') {
      mutation.mutate({
        target,
        goldProductId: id,
        reasons: reasons as (typeof REASONS.product)[number][],
        chainId: askChain && chainId ? chainId : undefined,
        ...common,
      }, sent);
    } else {
      mutation.mutate({ target, brandId: id, reasons: reasons as (typeof REASONS.brand)[number][], ...common }, sent);
    }
  };

  return (
    <Dialog open onClose={close} className="relative z-50">
      <DialogBackdrop transition className="fixed inset-0 bg-ink/50 transition-opacity duration-200 data-closed:opacity-0" />
      <div className="fixed inset-0 flex items-end justify-center p-0 sm:items-center sm:p-4">
        <DialogPanel
          transition
          className="relative max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-card border border-line bg-surface p-5 shadow-xl transition duration-200 data-closed:translate-y-4 data-closed:opacity-0 sm:rounded-card sm:p-6"
        >
          <button
            type="button"
            onClick={close}
            aria-label={t('close')}
            className="absolute top-3 right-3 rounded-control p-1.5 text-slate hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-teal"
          >
            <XMarkIcon aria-hidden className="size-5" />
          </button>

          {mutation.isSuccess ? (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <CheckCircleIcon aria-hidden className="size-12 text-teal" />
              <DialogTitle className="text-lg font-semibold">{t('thanksTitle')}</DialogTitle>
              <p className="max-w-sm text-sm text-ink-2">{t('thanksText')}</p>
              <button
                type="button"
                onClick={close}
                className="mt-2 rounded-control bg-ink px-4 py-2.5 text-sm font-medium text-paper hover:bg-ink-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
              >
                {t('done')}
              </button>
            </div>
          ) : (
            <form onSubmit={submit} className="flex flex-col gap-5">
              <div className="pr-8">
                <DialogTitle className="text-lg font-semibold tracking-tight">{t(`title.${target}`)}</DialogTitle>
                <p className="mt-1 line-clamp-2 text-sm text-slate">{name}</p>
              </div>

              <fieldset>
                <legend className="text-sm font-medium text-foreground">{t('whatsWrong')}</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {REASONS[target].map((reason) => (
                    <FilterChip
                      key={reason}
                      label={t(`reasons.${target}.${reason}` as 'reasons.product.other')}
                      checked={reasons.includes(reason)}
                      onChange={(on) => toggle(reason, on)}
                    />
                  ))}
                </div>
              </fieldset>

              {askChain ? (
                <Field>
                  <Label className="text-sm font-medium text-foreground">{t('whichChain')}</Label>
                  <Select
                    value={chainId}
                    onChange={(e) => setChainId(e.target.value)}
                    className="mt-1.5 block w-full rounded-control border border-line bg-surface px-3 py-2 text-base text-foreground sm:text-sm focus-visible:outline-2 focus-visible:outline-teal"
                  >
                    <option value="">{t('anyChain')}</option>
                    {chains.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : null}

              <Field>
                <Label className="text-sm font-medium text-foreground">{t('details')}</Label>
                <Textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value.slice(0, MESSAGE_MAX))}
                  rows={4}
                  placeholder={t('detailsPlaceholder')}
                  className="mt-1.5 block w-full resize-y rounded-control border border-line bg-surface px-3 py-2 text-base text-foreground sm:text-sm placeholder:text-slate focus-visible:outline-2 focus-visible:outline-teal"
                />
                <p className="mt-1 flex justify-between gap-3 text-xs text-slate">
                  <span>{t('noPersonal')}</span>
                  <span className="tabular-nums">
                    {message.length}/{MESSAGE_MAX}
                  </span>
                </p>
              </Field>

              {/* people never see or fill this; bots do */}
              <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
                <label>
                  Website
                  <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
                </label>
              </div>

              {mutation.isError ? <FormBanner tone="error">{tooMany ? t('tooMany') : t('failed')}</FormBanner> : null}

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={close}
                  className="rounded-control border border-line px-4 py-2.5 text-sm font-medium text-foreground hover:border-ink-2/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                >
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  disabled={!reasons.length || mutation.isPending}
                  className="rounded-control bg-ink px-4 py-2.5 text-sm font-medium text-paper hover:bg-ink-hover disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                >
                  {mutation.isPending ? t('sending') : t('send')}
                </button>
              </div>
              {!reasons.length ? <p className="-mt-3 text-right text-xs text-slate">{t('pickOne')}</p> : null}
            </form>
          )}
        </DialogPanel>
      </div>
    </Dialog>
  );
};
