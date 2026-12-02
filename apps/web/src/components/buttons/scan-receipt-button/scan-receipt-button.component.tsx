'use client';

import { CameraIcon } from '@heroicons/react/20/solid';
import { useTranslations } from 'next-intl';

import { useModal } from '@/context/modal/useModal.hook';
import { ModalTypeEnum } from '@/context/modal/Modal.context.types';

// the header's "Scan receipt" for signed-in users: an icon on phones, icon
// and label from sm up; opens the scan modal
export const ScanReceiptButton = () => {
  const t = useTranslations('Account');
  const { openModal } = useModal();
  return (
    <button
      type="button"
      onClick={() => openModal(ModalTypeEnum.ReceiptScan, {})}
      aria-label={t('scanReceipt')}
      className="inline-flex h-9 items-center gap-1.5 rounded-control bg-teal px-2.5 text-sm font-medium text-paper transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal sm:px-3"
    >
      <CameraIcon aria-hidden className="size-4" />
      <span className="hidden sm:inline">{t('scanReceipt')}</span>
    </button>
  );
};
