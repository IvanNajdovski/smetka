'use client';

import { useTranslations } from 'next-intl';

import { useModal } from '@/context/modal/useModal.hook';
import { ModalTypeEnum } from '@/context/modal/Modal.context.types';

import type { IProductAlertsButtonProps } from './product-alerts-button.types';

// My products' "Alert" link on a card with notifications on
export const ProductAlertsButton = ({ goldProductId, name }: IProductAlertsButtonProps) => {
  const { openModal } = useModal();
  const t = useTranslations('Savings');
  return (
    <button
      type="button"
      className="-my-1 py-1 text-xs font-medium text-teal underline"
      onClick={() => openModal(ModalTypeEnum.ProductAlerts, { goldProductId, name })}
    >
      {t('alerts')}
    </button>
  );
};
