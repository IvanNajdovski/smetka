'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import { CheckIcon, LinkIcon, ShareIcon } from '@heroicons/react/20/solid';
import { FormBanner } from '@smetka/ui';

import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';

import type { IShareListModalProps } from './share-list-modal.types';

const COPIED_MS = 2000;

// a saved list's read-only share link: turn it on, then send it (the
// phone's share sheet where there is one) or copy it; Stop sharing kills
// the link. Whoever opens it sees the list and its prices, never the owner.
export const ShareListModal = ({ config, onClose }: IShareListModalProps) => {
  const t = useTranslations('ShoppingList');
  const locale = useLocale();
  const { lists, setShared } = useShoppingList();
  const [isBusy, setIsBusy] = useState(false);
  const [isFailed, setIsFailed] = useState(false);
  const [isCopied, setIsCopied] = useState(false);

  const list = lists.find((l) => l.id === config.listId);
  const token = list?.shareToken;
  const url = token && typeof window !== 'undefined' ? `${window.location.origin}/${locale}/list/shared/${token}` : undefined;
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const turn = async (isShared: boolean) => {
    setIsBusy(true);
    setIsFailed(false);
    try {
      await setShared(config.listId, isShared);
    } catch {
      setIsFailed(true);
    } finally {
      setIsBusy(false);
    }
  };

  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), COPIED_MS);
    } catch {
      setIsFailed(true);
    }
  };

  const send = async () => {
    if (!url || !list) return;
    try {
      await navigator.share({ title: list.name, url });
    } catch {
      // closed the share sheet: nothing to do
    }
  };

  return (
    <Dialog open onClose={onClose} className="relative z-50">
      <DialogBackdrop transition className="fixed inset-0 bg-ink/50 transition-opacity duration-200 data-closed:opacity-0" />
      <div className="fixed inset-0 flex items-end justify-center p-0 sm:items-center sm:p-4">
        <DialogPanel
          transition
          className="flex w-full max-w-md flex-col gap-4 rounded-t-card border border-line bg-surface p-5 shadow-xl transition duration-200 data-closed:translate-y-4 data-closed:opacity-0 sm:rounded-card sm:p-6"
        >
          <DialogTitle className="text-lg font-semibold tracking-tight">{t('shareTitle', { name: list?.name ?? '' })}</DialogTitle>
          <p className="text-sm text-slate">{t('shareText')}</p>
          {isFailed ? <FormBanner tone="error">{t('shareFailed')}</FormBanner> : null}

          {url ? (
            <>
              <input
                readOnly
                value={url}
                aria-label={t('shareLink')}
                onFocus={(e) => e.currentTarget.select()}
                className="block w-full rounded-control border border-line bg-background px-3 py-2 text-base text-foreground sm:text-sm focus-visible:outline-2 focus-visible:outline-teal"
              />
              <div className="flex flex-wrap gap-2">
                {canShare ? (
                  <button
                    type="button"
                    onClick={() => void send()}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-control bg-teal px-4 py-2 text-sm font-medium text-paper hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                  >
                    <ShareIcon aria-hidden className="size-4" />
                    {t('shareSend')}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => void copy()}
                  className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-control px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal ${
                    canShare ? 'border border-line text-foreground hover:bg-background' : 'bg-teal text-paper hover:opacity-90'
                  }`}
                >
                  {isCopied ? <CheckIcon aria-hidden className="size-4" /> : <LinkIcon aria-hidden className="size-4" />}
                  <span aria-live="polite">{isCopied ? t('shareCopied') : t('shareCopy')}</span>
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-line pt-4">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void turn(false)}
                  className="rounded-control px-2 py-1 text-sm font-medium text-danger hover:bg-danger-soft disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-danger"
                >
                  {t('shareStop')}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-control border border-line px-4 py-2 text-sm font-medium text-foreground hover:bg-background focus-visible:outline-2 focus-visible:outline-teal"
                >
                  {t('done')}
                </button>
              </div>
            </>
          ) : (
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-control border border-line px-4 py-2 text-sm font-medium text-foreground hover:bg-background focus-visible:outline-2 focus-visible:outline-teal"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void turn(true)}
                className="inline-flex items-center gap-1.5 rounded-control bg-teal px-4 py-2 text-sm font-medium text-paper hover:opacity-90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
              >
                <LinkIcon aria-hidden className="size-4" />
                {t('shareCreate')}
              </button>
            </div>
          )}
        </DialogPanel>
      </div>
    </Dialog>
  );
};
