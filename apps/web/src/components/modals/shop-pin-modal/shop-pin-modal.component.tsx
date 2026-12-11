'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import type { Map as TMaplibreMap, Marker as TMaplibreMarker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

import { useTheme } from '@/context/theme/useTheme.hook';

import { MAP_STYLE_URLS, MK_BOUNDS } from '@/components/maps/store-map/store-map.constants';

import type { IShopPinModalProps } from './shop-pin-modal.types';

const PIN_ZOOM = 14;

// a theme token's current value (the marker is drawn outside React's classes)
const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();

// a pin for where the shopping list's trip starts, tapped (and dragged) on
// the map. Opens on the pin or location in use, else on the whole country. maplibre-gl needs the browser, so it's imported in
// the effect.
export const ShopPinModal = ({ config, onClose }: IShopPinModalProps) => {
  const t = useTranslations('ShopPlan');
  const tl = useTranslations('ShoppingList');
  const { theme } = useTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  const markerRef = useRef<TMaplibreMarker | null>(null);
  const [pin, setPin] = useState(config.start);

  useEffect(() => {
    let cancelled = false;
    let map: TMaplibreMap | undefined;
    void import('maplibre-gl').then(({ Map, Marker, NavigationControl, AttributionControl }) => {
      if (cancelled || !containerRef.current) return;
      map = new Map({
        container: containerRef.current,
        style: MAP_STYLE_URLS[theme],
        ...(config.start ? { center: [config.start.lng, config.start.lat] as [number, number], zoom: PIN_ZOOM } : { bounds: MK_BOUNDS }),
        attributionControl: false,
      });
      map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
      map.addControl(new AttributionControl({ compact: true }));
      const place = (lng: number, lat: number) => {
        if (!map) return;
        if (!markerRef.current) {
          markerRef.current = new Marker({ color: token('teal') || '#0f766e', draggable: true }).setLngLat([lng, lat]).addTo(map);
          markerRef.current.on('dragend', () => {
            const at = markerRef.current?.getLngLat();
            if (at) setPin({ lat: at.lat, lng: at.lng });
          });
        } else markerRef.current.setLngLat([lng, lat]);
        setPin({ lat, lng });
      };
      if (config.start) place(config.start.lng, config.start.lat);
      map.on('click', (e) => place(e.lngLat.lng, e.lngLat.lat));
    });
    return () => {
      cancelled = true;
      markerRef.current = null;
      map?.remove();
    };
    // built once per open (and theme)
  }, [theme]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Dialog open onClose={onClose} className="relative z-50">
      <DialogBackdrop transition className="fixed inset-0 bg-ink/50 transition-opacity duration-200 data-closed:opacity-0" />
      <div className="fixed inset-0 flex items-end justify-center p-0 sm:items-center sm:p-4">
        <DialogPanel
          transition
          className="flex w-full max-w-lg flex-col gap-4 rounded-t-card border border-line bg-surface p-5 shadow-xl transition duration-200 data-closed:translate-y-4 data-closed:opacity-0 sm:rounded-card sm:p-6"
        >
          <div className="flex flex-col gap-1">
            <DialogTitle className="text-lg font-semibold tracking-tight">{t('pinTitle')}</DialogTitle>
            <p className="text-sm text-slate">{t('pinHint')}</p>
          </div>
          <div ref={containerRef} aria-label={t('pinMap')} className="h-72 w-full overflow-hidden rounded-card border border-line sm:h-80" />
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-control border border-line px-4 py-2 text-sm font-medium text-foreground hover:bg-background focus-visible:outline-2 focus-visible:outline-teal"
            >
              {tl('cancel')}
            </button>
            <button
              type="button"
              disabled={!pin}
              onClick={() => {
                if (!pin) return;
                config.onPin(pin.lat, pin.lng);
                onClose();
              }}
              className="rounded-control bg-teal px-4 py-2 text-sm font-medium text-paper hover:opacity-90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
            >
              {t('pinSave')}
            </button>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  );
};
