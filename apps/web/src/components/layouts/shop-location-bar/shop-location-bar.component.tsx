'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { AdjustmentsHorizontalIcon, MapPinIcon } from '@heroicons/react/20/solid';

import { useChainDirectoryQuery } from '@/api/queries/landing/landing.queries';
import { ModalTypeEnum } from '@/context/modal/Modal.context.types';
import { useModal } from '@/context/modal/useModal.hook';
import { formatDenars } from '@/utils/helpers/price.helpers';

import { ShopPrefsSheet } from '@/components/modals/shop-prefs-sheet/shop-prefs-sheet.component';

import type { IShopLocationBarProps } from './shop-location-bar.types';

// Where the plan is for, in one line ("Karpoš · 3 km · 6 markets",
// docs/shopping-flow.md section 3); a tap opens the sheet with location,
// distance, markets, shopping preference and budget.
export const ShopLocationBar = ({ shop, className = '', budget, onBudget }: IShopLocationBarProps) => {
  const t = useTranslations('ShopPrefs');
  const ts = useTranslations('Shop');
  const locale = useLocale();
  const { openModal } = useModal();
  const [open, setOpen] = useState(false);
  const directory = useChainDirectoryQuery();
  const { location, isNearby, maxKm, start, town, prefs } = shop;
  const total = directory.data?.chains.length ?? 0;
  const markets = Math.max(0, total - (prefs.excludedChainIds ?? []).filter((id) => directory.data?.chains.some((c) => c.chain.id === id)).length);

  const place =
    location.status === 'locating'
      ? t('sheetLocating')
      : isNearby
        ? (shop.result?.town ?? (location.status === 'found' && location.source === 'pin' ? t('placePin') : t('placeNear')))
        : (town ?? t('placeNone'));
  const line = !isNearby && !town
    ? place
    : isNearby
      ? t('placeLine', { place, km: String(maxKm), markets })
      : t('placeLineTown', { place, markets });
  const shown = budget ? `${line} · ${ts('budgetShort', { amount: formatDenars(budget, locale) })}` : line;

  const openPin = () => {
    setOpen(false);
    openModal(ModalTypeEnum.ShopPin, { start, onPin: shop.placePin });
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex min-w-0 items-center gap-1.5 rounded-control px-2 py-2 text-sm font-medium text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal ${className}`}
      >
        <MapPinIcon aria-hidden className="size-4 shrink-0" />
        <span className="truncate">{shown}</span>
        <AdjustmentsHorizontalIcon aria-hidden className="size-4 shrink-0" />
      </button>
      {open ? (
        <ShopPrefsSheet
          prefs={prefs}
          onApply={shop.applyPrefs}
          onPin={openPin}
          onClose={() => setOpen(false)}
          budget={budget}
          onBudget={onBudget}
        />
      ) : null}
    </>
  );
};
