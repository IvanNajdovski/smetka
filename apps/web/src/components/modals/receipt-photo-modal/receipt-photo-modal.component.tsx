import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import { XMarkIcon } from '@heroicons/react/20/solid';
import { useTranslations } from 'next-intl';

import type { IReceiptPhotoModalProps } from './receipt-photo-modal.types';

const BUTTON =
  'rounded-control border border-line px-4 py-2.5 text-sm font-medium text-foreground hover:bg-ink-2/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal';

// One of the scan's photos at full size, to see whether it's sharp. Rendered
// inside receipt-scan-modal's dialog (not by ModalRenderer, which holds one
// modal), so closing it leaves the scan open.
export const ReceiptPhotoModal = ({ photos, index, onClose, onReplace, onRemove }: IReceiptPhotoModalProps) => {
  const t = useTranslations('Receipts');
  const title = t('photoOf', { number: index + 1, count: photos.length });

  return (
    <Dialog open onClose={onClose} className="relative z-50">
      <DialogBackdrop className="fixed inset-0 bg-ink/60" />
      <div className="fixed inset-0 flex items-center justify-center p-3 sm:p-4">
        <DialogPanel className="flex max-h-full w-full max-w-xl flex-col rounded-card border border-line bg-surface shadow-xl">
          <div className="flex shrink-0 items-center gap-3 border-b border-line p-4">
            <DialogTitle className="min-w-0 flex-1 text-base font-semibold tracking-tight">{title}</DialogTitle>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('close')}
              className="rounded-control p-1.5 text-slate hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-teal"
            >
              <XMarkIcon aria-hidden className="size-5" />
            </button>
          </div>
          <div className="flex min-h-0 flex-1 justify-center overflow-auto p-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL, nothing to optimize */}
            <img src={photos[index]?.url} alt={title} className="max-h-[70dvh] max-w-full object-contain" />
          </div>
          {onReplace && onRemove ? (
            <div className="flex shrink-0 justify-end gap-2 border-t border-line p-4">
              <button type="button" onClick={() => onRemove(index)} className={BUTTON}>
                {t('deletePhoto')}
              </button>
              <button type="button" onClick={() => onReplace(index)} className={BUTTON}>
                {t('replacePhoto')}
              </button>
            </div>
          ) : null}
        </DialogPanel>
      </div>
    </Dialog>
  );
};
