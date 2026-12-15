'use client';

import { useState } from 'react';

import { BaseInput, FormBanner } from '@smetka/ui';

import { useSetStoreLocationMutation } from '@/api/queries/admin/admin-data.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { PIN_ERRORS, PIN_SOURCE_LABELS } from '@/components/cards/chain-store-card/chain-store-card.constants';
import { metresBetween, parsePin } from '@/components/cards/chain-store-card/chain-store-card.helpers';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import type { IStoreLocationFormProps } from './store-location-form.types';

const pinUrl = (lat: number, lng: number) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;

// Move a store's pin: paste Google Maps' copied coordinates or a place link,
// check the new pin (how far it moves, open it on the map), fix the street if
// needed, Save. Saved as your pin (exact), which the daily store upsert and
// the pin scripts keep.
export const StoreLocationForm = ({ store, onDone }: IStoreLocationFormProps) => {
  const saveMutation = useSetStoreLocationMutation();
  const [pasted, setPasted] = useState('');
  const [address, setAddress] = useState(store.address);

  const parsed = pasted.trim() ? parsePin(pasted) : undefined;
  const pin = parsed && 'lat' in parsed ? parsed : undefined;
  const current = store.lat !== undefined && store.lng !== undefined ? { lat: store.lat, lng: store.lng } : undefined;
  const addressChanged = address.trim() !== '' && address.trim() !== store.address;

  const save = () => {
    const target = pin ?? current;
    if (!target) return;
    saveMutation.mutate(
      { storeId: store.storeId, body: { ...target, ...(addressChanged ? { address: address.trim() } : {}) } },
      { onSuccess: onDone },
    );
  };

  return (
    <div className="rounded-lg border border-line bg-background p-3 text-xs">
      <p className="text-slate">
        Now:{' '}
        {current ? (
          <a href={pinUrl(current.lat, current.lng)} target="_blank" rel="noreferrer" className="font-mono text-teal hover:underline">
            {current.lat}, {current.lng}
          </a>
        ) : (
          'no pin'
        )}
        {store.geocodeSource ? ` · ${PIN_SOURCE_LABELS[store.geocodeSource] ?? store.geocodeSource}` : ''}
        {store.geocodeConfidence !== undefined && store.geocodeConfidence < 0.9 ? ' · approximate' : ''}
      </p>

      <label className="mt-2 block text-slate">
        New pin
        <BaseInput
          value={pasted}
          onChange={(e) => setPasted(e.target.value)}
          placeholder="41.977132, 21.443735 or a Google Maps link"
          aria-label="New pin"
        />
      </label>
      {parsed && 'error' in parsed ? <p className="mt-1 text-amber">{PIN_ERRORS[parsed.error]}</p> : null}
      {pin ? (
        <p className="mt-1 text-ink-2">
          →{' '}
          <a href={pinUrl(pin.lat, pin.lng)} target="_blank" rel="noreferrer" className="font-mono text-teal hover:underline">
            {pin.lat}, {pin.lng} ↗
          </a>
          {current ? ` · moves ${metresBetween(current, pin).toLocaleString()} m` : ''}
        </p>
      ) : null}

      <label className="mt-2 block text-slate">
        Street
        <BaseInput value={address} onChange={(e) => setAddress(e.target.value)} aria-label="Street address" />
      </label>

      {saveMutation.error ? (
        <div className="mt-2">
          <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(saveMutation.error, 'Couldn’t save the location.')}</FormBanner>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-2">
        <ActionButton
          variant="approve"
          size="sm"
          onClick={save}
          disabled={!pin && !(addressChanged && current)}
          loading={saveMutation.isPending}
        >
          {pin ? 'Save pin' : 'Save street'}
        </ActionButton>
        <ActionButton variant="neutral" size="sm" onClick={onDone}>
          Cancel
        </ActionButton>
      </div>
    </div>
  );
};
