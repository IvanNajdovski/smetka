'use client';

import { useState } from 'react';
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle, Field, Input, Label, Textarea } from '@headlessui/react';
import { XMarkIcon } from '@heroicons/react/20/solid';
import { CheckCircleIcon } from '@heroicons/react/24/outline';
import { useLocale, useTranslations } from 'next-intl';
import { FilterChip, FormBanner } from '@smetka/ui';
import { ApiError } from '@smetka/api-client';

import { useRequestChainMutation } from '@/api/queries/reports/reports.queries';
import { Link } from '@/i18n/navigation';
import { AnalyticsServices } from '@/utils/services/analytics.services';
import { AnalyticsEventEnum } from '@/utils/constants/analytics.constants';


import { CONTACT_MAX, INPUT_CLASS, KINDS, MESSAGE_MAX, NAME_MAX, REQUESTERS, TOWN_MAX } from './request-chain-modal.constants';
import type { IRequestChainModalProps } from './request-chain-modal.types';

// "Store missing? Request it": a shopper asks for a chain they use, or the
// owner asks to be listed (then a contact is required, plus the number of
// stores). Name required; kind, town and a note optional. No account; the
// hidden "website" field catches bots. Rendered by ModalRenderer only while
// open; lands on the admin's Reports page, "Chain requests" tab.
export const RequestChainModal = ({ config, onClose }: IRequestChainModalProps) => {
  const t = useTranslations('RequestChain');
  const locale = useLocale();
  const mutation = useRequestChainMutation();

  const [requester, setRequester] = useState<'shopper' | 'owner'>(config.requester ?? 'shopper');
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [storeCount, setStoreCount] = useState('');
  const [kinds, setKinds] = useState<string[]>([]);
  const [town, setTown] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState('');

  const tooMany = mutation.error instanceof ApiError && mutation.error.status === 429;
  const owner = requester === 'owner';
  const nameOk = name.trim().length >= 2;
  const contactOk = !owner || contact.trim().length >= 5;
  const stores = Number.parseInt(storeCount, 10);

  const toggle = (kind: string, on: boolean) =>
    setKinds((current) => (on ? [...current, kind] : current.filter((k) => k !== kind)));

  const close = onClose;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!nameOk || !contactOk) return;
    mutation.mutate({
      requester,
      contact: owner ? contact.trim() : undefined,
      storeCount: owner && stores >= 1 ? Math.min(stores, 10000) : undefined,
      name: name.trim(),
      kinds: kinds as (typeof KINDS)[number][],
      town: town.trim() || undefined,
      message: message.trim() || undefined,
      locale: locale as 'mk' | 'en' | 'sq',
      website: website || undefined,
    }, { onSuccess: () => AnalyticsServices.track(AnalyticsEventEnum.RequestChain, { requester }) });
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
              <p className="max-w-sm text-sm text-ink-2">{owner ? t('thanksOwner') : t('thanksText')}</p>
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
                <DialogTitle className="text-lg font-semibold tracking-tight">{t('title')}</DialogTitle>
                <p className="mt-1 text-sm text-slate">{owner ? t('introOwner') : t('intro')}</p>
              </div>

              <fieldset>
                <legend className="text-sm font-medium text-foreground">{t('who')}</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {REQUESTERS.map((r) => (
                    <FilterChip key={r} label={t(`requesters.${r}`)} checked={requester === r} onChange={() => setRequester(r)} />
                  ))}
                </div>
              </fieldset>

              <Field>
                <Label className="text-sm font-medium text-foreground">{t('name')}</Label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value.slice(0, NAME_MAX))}
                  placeholder={t('namePlaceholder')}
                  required
                  className={INPUT_CLASS}
                />
              </Field>

              {owner ? (
                <div className="grid gap-5 sm:grid-cols-[1fr_8rem]">
                  <Field>
                    <Label className="text-sm font-medium text-foreground">{t('contact')}</Label>
                    <Input
                      value={contact}
                      onChange={(e) => setContact(e.target.value.slice(0, CONTACT_MAX))}
                      placeholder={t('contactPlaceholder')}
                      required
                      className={INPUT_CLASS}
                    />
                  </Field>
                  <Field>
                    <Label className="text-sm font-medium text-foreground">{t('storeCount')}</Label>
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={10000}
                      value={storeCount}
                      onChange={(e) => setStoreCount(e.target.value.replace(/\D/g, '').slice(0, 5))}
                      className={INPUT_CLASS}
                    />
                  </Field>
                </div>
              ) : null}

              <fieldset>
                <legend className="text-sm font-medium text-foreground">{t('kind')}</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {KINDS.map((kind) => (
                    <FilterChip
                      key={kind}
                      label={t(`kinds.${kind}`)}
                      checked={kinds.includes(kind)}
                      onChange={(on) => toggle(kind, on)}
                    />
                  ))}
                </div>
              </fieldset>

              <Field>
                <Label className="text-sm font-medium text-foreground">{t('town')}</Label>
                <Input
                  value={town}
                  onChange={(e) => setTown(e.target.value.slice(0, TOWN_MAX))}
                  placeholder={t('townPlaceholder')}
                  className={INPUT_CLASS}
                />
              </Field>

              <Field>
                <Label className="text-sm font-medium text-foreground">{t('details')}</Label>
                <Textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value.slice(0, MESSAGE_MAX))}
                  rows={3}
                  placeholder={t('detailsPlaceholder')}
                  className={`${INPUT_CLASS} resize-y`}
                />
                <p className="mt-1 flex justify-between gap-3 text-xs text-slate">
                  <span>
                    {owner ? t('ownerContactNote') : t('noPersonal')}{' '}
                    {owner ? (
                      <Link href="/privacy" target="_blank" className="font-medium text-teal hover:underline">
                        {t('ownerPrivacy')}
                      </Link>
                    ) : null}
                  </span>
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
                  disabled={!nameOk || !contactOk || mutation.isPending}
                  className="rounded-control bg-ink px-4 py-2.5 text-sm font-medium text-paper hover:bg-ink-hover disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                >
                  {mutation.isPending ? t('sending') : t('send')}
                </button>
              </div>
            </form>
          )}
        </DialogPanel>
      </div>
    </Dialog>
  );
};
