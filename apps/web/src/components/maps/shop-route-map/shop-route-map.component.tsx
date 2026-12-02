'use client';

import { useEffect, useRef } from 'react';
import type { Map as TMaplibreMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

import { useTheme } from '@/context/theme/useTheme.hook';

import { MAP_STYLE_URLS } from '@/components/maps/store-map/store-map.constants';

import { isPinned } from './shop-route-map.helpers';
import type { IShopRouteMapProps } from './shop-route-map.types';

// a theme token's current value (the map draws on a canvas, so it can't use classes)
const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();

// the shopping list's plan on a map: the user's start (rounded), each stop as a
// numbered pin, and the car route from our own OSRM (`path`), or a dashed
// straight line in visiting order while there is none. OpenFreeMap tiles, Positron
// or Dark with the theme; maplibre-gl needs the browser, so it's imported in the effect.
export const ShopRouteMap = ({ stores, start, path }: IShopRouteMapProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  // the map follows the theme: rebuilt on the other style when it changes
  const { theme } = useTheme();

  const pinned = stores.filter(isPinned);
  const key = [start ? `${start.lat},${start.lng}` : '', path ? `road:${path.length}` : 'straight', ...pinned.map((s) => s.storeId)].join('|');

  useEffect(() => {
    let cancelled = false;
    let map: TMaplibreMap | undefined;
    let observer: ResizeObserver | undefined;
    if (!pinned.length) return;
    void import('maplibre-gl').then(({ Map, NavigationControl, AttributionControl, LngLatBounds }) => {
      if (cancelled || !containerRef.current) return;
      map = new Map({
        container: containerRef.current,
        style: MAP_STYLE_URLS[theme],
        center: [pinned[0].lng, pinned[0].lat],
        zoom: 12,
        attributionControl: false,
        cooperativeGestures: true,
      });
      map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
      map.addControl(new AttributionControl({ compact: true }));

      map.on('load', () => {
        if (!map) return;
        const teal = token('teal') || '#0f766e';
        const ink = token('ink') || '#111827';
        const paper = token('paper') || '#ffffff';
        const stopsLine: [number, number][] = [
          ...(start ? [[start.lng, start.lat] as [number, number]] : []),
          ...pinned.map((s) => [s.lng, s.lat] as [number, number]),
        ];
        const line = path?.length ? path : stopsLine;
        map.addSource('route', {
          type: 'geojson',
          data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: line } },
        });
        map.addLayer({
          id: 'route',
          type: 'line',
          source: 'route',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: path?.length
            ? { 'line-color': teal, 'line-width': 4, 'line-opacity': 0.85 }
            : { 'line-color': teal, 'line-width': 3, 'line-dasharray': [1.5, 1.5] },
        });
        map.addSource('stops', {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: [
              ...(start
                ? [{ type: 'Feature' as const, properties: { label: '', start: true }, geometry: { type: 'Point' as const, coordinates: [start.lng, start.lat] } }]
                : []),
              ...pinned.map((s) => ({
                type: 'Feature' as const,
                // the number on the store's card
                properties: { label: String(stores.indexOf(s) + 1), start: false },
                geometry: { type: 'Point' as const, coordinates: [s.lng, s.lat] },
              })),
            ],
          },
        });
        map.addLayer({
          id: 'stops',
          type: 'circle',
          source: 'stops',
          paint: {
            'circle-radius': ['case', ['get', 'start'], 6, 11],
            'circle-color': ['case', ['get', 'start'], ink, teal],
            'circle-stroke-color': paper,
            'circle-stroke-width': 2,
          },
        });
        map.addLayer({
          id: 'stop-labels',
          type: 'symbol',
          source: 'stops',
          layout: { 'text-field': ['get', 'label'], 'text-size': 12, 'text-font': ['Noto Sans Bold'], 'text-allow-overlap': true },
          paint: { 'text-color': paper },
        });

        const bounds = new LngLatBounds();
        for (const point of [...line, ...stopsLine]) bounds.extend(point);
        // the modal is still animating open when this runs, so fit again
        // whenever the box settles or changes size (else a pin sits on the edge)
        const fit = () => {
          if (!map) return;
          map.resize();
          map.fitBounds(bounds, { padding: 44, maxZoom: 15, duration: 0 });
        };
        fit();
        if (containerRef.current) {
          observer = new ResizeObserver(fit);
          observer.observe(containerRef.current);
        }
      });
    });
    return () => {
      cancelled = true;
      observer?.disconnect();
      map?.remove();
    };
    // rebuilt only when the stops or the start change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, theme]);

  if (!pinned.length) return null;
  return <div ref={containerRef} className="h-56 w-full overflow-hidden rounded-card border border-line bg-photo sm:h-64" />;
};
