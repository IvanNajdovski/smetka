'use client';

import { useTranslations } from 'next-intl';

import { ShoppingCartIcon } from '@heroicons/react/20/solid';

import { useModal } from '@/context/modal/useModal.hook';
import { ModalTypeEnum } from '@/context/modal/Modal.context.types';

// "Shop now" on My products: opens the plan of where to buy what the user follows
export const ShopNowButton = () => {
  const { openModal } = useModal();
  const t = useTranslations('ShopPlan');
  return (
    <button
      type="button"
      onClick={() => openModal(ModalTypeEnum.ShopPlan, {})}
      className="inline-flex h-9 items-center gap-1.5 rounded-control bg-teal px-3 text-sm font-medium text-paper transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
    >
      <ShoppingCartIcon aria-hidden className="size-4" />
      {t('title')}
    </button>
  );
};
