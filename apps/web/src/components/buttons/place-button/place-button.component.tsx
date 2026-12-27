'use client';

import { useState } from 'react';
import { ChevronRightIcon, MapPinIcon } from '@heroicons/react/20/solid';
import { useTranslations } from 'next-intl';

import { PlaceModal } from '@/components/modals/place-modal/place-modal.component';

import type { IPlaceButtonProps } from './place-button.types';

// The place in one row, inside Shopping: opens "Your location", and a
// choice there comes back here
export const PlaceButton = ({ place, onChange, maxKm, onMaxKm }: IPlaceButtonProps) => {
  const t = useTranslations('YourLocation');
  const [isOpen, setIsOpen] = useState(false);
  const name = !place ? t('none') : 'town' in place ? place.town : t(place.label === 'gps' ? 'current' : 'chosen');

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="flex w-full items-center gap-2 rounded-control border border-teal bg-teal-soft/40 px-3 py-2.5 text-left text-sm font-medium text-foreground hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
      >
        <MapPinIcon aria-hidden className="size-5 shrink-0 text-teal" />
        <span className="min-w-0 flex-1 truncate">
          {name}
          {place && 'lat' in place ? ` · ${t('km', { km: String(maxKm) })}` : ''}
        </span>
        <ChevronRightIcon aria-hidden className="size-5 shrink-0 text-teal" />
      </button>
      {isOpen ? (
        <PlaceModal
          place={place}
          maxKm={maxKm}
          onMaxKm={onMaxKm}
          onChange={(next) => {
            setIsOpen(false);
            onChange(next);
          }}
          onClose={() => setIsOpen(false)}
        />
      ) : null}
    </>
  );
};
