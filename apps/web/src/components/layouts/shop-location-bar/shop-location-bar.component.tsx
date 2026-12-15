'use client';

import { useTranslations } from 'next-intl';
import { MapPinIcon } from '@heroicons/react/20/solid';
import { ViewfinderCircleIcon } from '@heroicons/react/24/outline';

import { ModalTypeEnum } from '@/context/modal/Modal.context.types';
import { useModal } from '@/context/modal/useModal.hook';

import { SHOP_MAX_KM_OPTIONS } from '@/components/layouts/shop-plan-panel/shop-plan-panel.constants';

import type { IShopLocationBarProps } from './shop-location-bar.types';

// bare text buttons; the one in use sits on a soft teal
const BUTTON =
  'inline-flex min-w-0 items-center gap-1 rounded-control px-1 py-2 text-xs sm:px-2 sm:text-sm font-medium transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-teal';
const ON = 'bg-teal-soft text-teal';
const OFF = 'text-teal hover:bg-teal-soft';

export const ShopLocationBar = ({ shop, className = '' }: IShopLocationBarProps) => {
  const t = useTranslations('ShopPlan');
  const tl = useTranslations('ShoppingList');
  const { openModal } = useModal();
  const { location, isNearby, isPin, maxKm, start } = shop;
  const locating = location.status === 'locating';
  const failed = location.status === 'unavailable';

  const openPin = () => openModal(ModalTypeEnum.ShopPin, { start, onPin: shop.placePin });

  return (
    <div className={`flex min-w-0 items-center gap-0.5 whitespace-nowrap sm:gap-1 ${className}`}>
      <button
        type="button"
        onClick={shop.locateMe}
        disabled={locating}
        aria-pressed={isNearby && !isPin}
        title={failed ? t('noLocation') : undefined}
        className={`${BUTTON} ${isNearby && !isPin ? ON : failed ? 'text-amber hover:bg-amber-soft' : OFF}`}
      >
        <ViewfinderCircleIcon aria-hidden className="size-4 shrink-0 max-[380px]:hidden" />
        <span className="truncate">{locating ? t('locatingShort') : t('useLocation')}</span>
      </button>
      <button type="button" onClick={openPin} aria-pressed={isPin} className={`${BUTTON} ${isPin ? ON : OFF}`}>
        <MapPinIcon aria-hidden className="size-4 shrink-0 max-[380px]:hidden" />
        <span className="truncate sm:hidden">{t('addPin')}</span>
        <span className="hidden truncate sm:inline">{isPin ? t('movePin') : t('addPin')}</span>
      </button>
      {isNearby ? (
        // how far: nothing beyond it is shown; at the bar's right end
        <div role="radiogroup" aria-label={tl('maxDistance')} className="ml-auto flex shrink-0 rounded-control border border-line bg-surface p-0.5">
          {SHOP_MAX_KM_OPTIONS.map((km) => (
            <button
              key={km}
              type="button"
              role="radio"
              aria-checked={maxKm === km}
              onClick={() => shop.pickKm(km)}
              className={`rounded-control px-1 py-1.5 text-xs sm:px-2.5 sm:py-1 font-medium tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-teal ${
                maxKm === km ? 'bg-teal text-paper' : 'text-ink-2 hover:text-teal'
              }`}
            >
              {tl('kmShort', { km: String(km) })}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
};
