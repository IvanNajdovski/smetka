'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { GeoJSONSource, Map as TMaplibreMap, Marker as TMaplibreMarker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

import { useTheme } from '@/context/theme/useTheme.hook';

import { roundCoordinate } from '@/components/layouts/shop-plan-panel/shop-plan-panel.helpers';
import { MAP_STYLE_URLS, MK_BOUNDS } from '@/components/maps/store-map/store-map.constants';

import type { IPlaceMapProps } from './place-map.types';

const PIN_ZOOM = 14;

// a theme token's current value (the marker is drawn outside React's classes)
const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();

// the area as a polygon GeoJSON can draw (nothing without a pin)
const circle = (at: { lat: number; lng: number } | undefined, km: number) => ({
  type: 'Feature' as const,
  properties: {},
  geometry: {
    type: 'Polygon' as const,
    coordinates: at
      ? [
          Array.from({ length: 65 }, (_, i) => {
            const angle = (i / 64) * 2 * Math.PI;
            return [
              at.lng + ((km / 111) * Math.cos(angle)) / Math.cos((at.lat * Math.PI) / 180),
              at.lat + (km / 111) * Math.sin(angle),
            ];
          }),
        ]
      : [],
  },
});

// "Your location"'s map tab: a pin tapped on the map and dragged to fit, then
// confirmed. Opens on the pin or location in use, else on the whole country.
// maplibre-gl needs the browser, so it's imported in the effect.
export const PlaceMap = ({ start, maxKm, onConfirm }: IPlaceMapProps) => {
  const t = useTranslations('YourLocation');
  const { theme } = useTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  const markerRef = useRef<TMaplibreMarker | null>(null);
  const mapRef = useRef<TMaplibreMap | null>(null);
  const [pin, setPin] = useState(start);
  const [isDrawn, setIsDrawn] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let map: TMaplibreMap | undefined;
    void import('maplibre-gl').then(({ Map, Marker, NavigationControl, AttributionControl }) => {
      if (cancelled || !containerRef.current) return;
      map = new Map({
        container: containerRef.current,
        style: MAP_STYLE_URLS[theme],
        ...(start ? { center: [start.lng, start.lat] as [number, number], zoom: PIN_ZOOM } : { bounds: MK_BOUNDS }),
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
      mapRef.current = map;
      map.on('load', () => {
        if (cancelled || !map) return;
        const color = token('teal') || '#0f766e';
        map.addSource('area', { type: 'geojson', data: circle(undefined, 0) });
        map.addLayer({ id: 'area-fill', type: 'fill', source: 'area', paint: { 'fill-color': color, 'fill-opacity': 0.12 } });
        map.addLayer({ id: 'area-line', type: 'line', source: 'area', paint: { 'line-color': color, 'line-width': 2 } });
        setIsDrawn(true);
      });
      if (start) place(start.lng, start.lat);
      map.on('click', (e) => place(e.lngLat.lng, e.lngLat.lat));
    });
    return () => {
      cancelled = true;
      markerRef.current = null;
      mapRef.current = null;
      setIsDrawn(false);
      map?.remove();
    };
    // built once per open (and theme)
  }, [theme]); // eslint-disable-line react-hooks/exhaustive-deps

  // the area follows the pin; another distance brings all of it into view
  useEffect(() => {
    if (isDrawn) mapRef.current?.getSource<GeoJSONSource>('area')?.setData(circle(pin, maxKm));
  }, [isDrawn, pin, maxKm]);
  useEffect(() => {
    if (!isDrawn || !pin) return;
    const lat = maxKm / 111;
    const lng = lat / Math.cos((pin.lat * Math.PI) / 180);
    mapRef.current?.fitBounds(
      [
        [pin.lng - lng, pin.lat - lat],
        [pin.lng + lng, pin.lat + lat],
      ],
      { padding: 16, duration: 300 },
    );
  }, [isDrawn, maxKm, !pin]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-slate">{t('mapHelp')}</p>
      <div ref={containerRef} aria-label={t('mapLabel')} className="h-72 w-full overflow-hidden rounded-card border border-line sm:h-80" />
      <button
        type="button"
        disabled={!pin}
        onClick={() => {
          if (pin) onConfirm({ lat: roundCoordinate(pin.lat), lng: roundCoordinate(pin.lng) });
        }}
        className="w-full rounded-control bg-teal px-4 py-2.5 text-sm font-medium text-paper hover:opacity-90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
      >
        {t('mapConfirm')}
      </button>
    </div>
  );
};
