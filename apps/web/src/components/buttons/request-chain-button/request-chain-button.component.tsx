'use client';

import { BuildingStorefrontIcon, PlusCircleIcon } from '@heroicons/react/20/solid';
import { useTranslations } from 'next-intl';

import { useModal } from '@/context/modal/useModal.hook';
import { ModalTypeEnum } from '@/context/modal/Modal.context.types';

import type { IRequestChainButtonProps } from './request-chain-button.types';

// "Store missing? Request it" (or, with `owner`, "Own a store? Get listed"):
// a quiet link that opens the chain request modal on that side
export const RequestChainButton = ({ owner = false, className = '-my-1.5 py-1.5' }: IRequestChainButtonProps) => {
  const t = useTranslations('RequestChain');
  const { openModal } = useModal();

  return (
    <button
      type="button"
      onClick={() => openModal(ModalTypeEnum.RequestChain, { requester: owner ? 'owner' : 'shopper' })}
      className={`inline-flex items-center gap-1.5 rounded-control text-left text-sm text-slate hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal ${className}`}
    >
      {owner ? <BuildingStorefrontIcon aria-hidden className="size-4 shrink-0" /> : <PlusCircleIcon aria-hidden className="size-4 shrink-0" />}
      {owner ? t('openOwner') : t('open')}
    </button>
  );
};
