'use client';

import { CameraIcon } from '@heroicons/react/20/solid';
import { useTranslations } from 'next-intl';

import { useModal } from '@/context/modal/useModal.hook';
import { ModalTypeEnum } from '@/context/modal/Modal.context.types';

// "Scan receipt" on the Receipts page, always there (empty or not); opens
// the scan modal
export const ScanReceiptButton = () => {
  const t = useTranslations('Account');
  const { openModal } = useModal();
  return (
    <button
      type="button"
      onClick={() => openModal(ModalTypeEnum.ReceiptScan, {})}
      className="inline-flex h-9 items-center gap-1.5 rounded-control bg-teal px-3 text-sm font-medium text-paper transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
    >
      <CameraIcon aria-hidden className="size-4" />
      {t('scanReceipt')}
    </button>
  );
};
