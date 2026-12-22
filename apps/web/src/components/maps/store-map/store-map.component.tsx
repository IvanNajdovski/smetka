'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { GeoJSONSource, Map as TMaplibreMap, Popup as TMaplibrePopup } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

import { useTheme } from '@/context/theme/useTheme.hook';

import { CLUSTER_ABOVE, MAP_STYLE_URLS, MK_BOUNDS, SELECTED_ZOOM } from './store-map.constants';
import type { IStoreMapProps } from './store-map.types';

const SOURCE_ID = 'stores';

// a theme token's current value (the map draws on a canvas, so it can't use classes)
const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();

// the chain page's store map: MapLibre on OpenFreeMap tiles (Positron, or
// Dark in dark mode), one pin per store with a point: filled for a street
// address, hollow for an approximate one (a neighbourhood or town); pins
// cluster when there are many. Clicking a pin tells the page; `selectedId`
// flies there and opens the store's popup. maplibre-gl is ESM and needs
// the browser, so it's imported inside the effect.
export const StoreMap = ({ stores, selectedId, onSelect, onDismiss }: IStoreMapProps) => {
  const t = useTranslations('ChainPage');
  const containerRef = useRef<HTMLDivElement>(null);
  // the map follows the theme: rebuilt on the other style when it changes
  const { theme } = useTheme();
  const popupRef = useRef<TMaplibrePopup | null>(null);
  const onSelectRef = useRef(onSelect);
  // the map once its pins are drawn: a store picked before that, or before a
  // rebuild, is opened when it's ready
  const [readyMap, setReadyMap] = useState<TMaplibreMap | null>(null);
  const onDismissRef = useRef(onDismiss);
  // our own removal: the ref is emptied first, so 'close' isn't taken for the reader's
  const dropPopup = () => {
    const popup = popupRef.current;
    popupRef.current = null;
    popup?.remove();
  };
  useEffect(() => {
    onSelectRef.current = onSelect;
    onDismissRef.current = onDismiss;
  }, [onSelect, onDismiss]);

  const pinned = stores.filter((s) => s.lat !== undefined && s.lng !== undefined);
  const pinnedKey = pinned.map((s) => s.id).join(',');

  useEffect(() => {
    let cancelled = false;
    let map: TMaplibreMap | undefined;
    void import('maplibre-gl').then(({ Map, NavigationControl, AttributionControl, LngLatBounds }) => {
      if (cancelled || !containerRef.current) return;
      map = new Map({
        container: containerRef.current,
        style: MAP_STYLE_URLS[theme],
        bounds: MK_BOUNDS,
        attributionControl: false,
        cooperativeGestures: true,
      });
      map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
      // the style's own attribution credits OpenFreeMap, OpenMapTiles and OpenStreetMap
      map.addControl(new AttributionControl({ compact: true }));

      map.on('load', () => {
        if (!map) return;
        const teal = token('teal') || '#0f766e';
        const surface = token('surface') || '#ffffff';
        map.addSource(SOURCE_ID, {
          type: 'geojson',
          cluster: pinned.length > CLUSTER_ABOVE,
          clusterRadius: 40,
          data: {
            type: 'FeatureCollection',
            features: pinned.map((s) => ({
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [s.lng as number, s.lat as number] },
              properties: { id: s.id, approximate: s.approximate },
            })),
          },
        });
        map.addLayer({
          id: 'clusters',
          type: 'circle',
          source: SOURCE_ID,
          filter: ['has', 'point_count'],
          paint: {
            'circle-color': teal,
            'circle-opacity': 0.85,
            'circle-radius': ['step', ['get', 'point_count'], 14, 10, 18, 30, 24],
            'circle-stroke-color': surface,
            'circle-stroke-width': 2,
          },
        });
        map.addLayer({
          id: 'cluster-count',
          type: 'symbol',
          source: SOURCE_ID,
          filter: ['has', 'point_count'],
          layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 12, 'text-font': ['Noto Sans Bold'] },
          paint: { 'text-color': surface },
        });
        map.addLayer({
          id: 'stores',
          type: 'circle',
          source: SOURCE_ID,
          filter: ['!', ['has', 'point_count']],
          paint: {
            'circle-radius': 7,
            'circle-color': ['case', ['get', 'approximate'], surface, teal],
            'circle-stroke-color': teal,
            'circle-stroke-width': ['case', ['get', 'approximate'], 2.5, 2],
          },
        });

        map.on('click', 'stores', (e) => {
          const id = e.features?.[0]?.properties?.id;
          if (typeof id === 'string') onSelectRef.current(id);
        });
        map.on('click', 'clusters', async (e) => {
          const feature = e.features?.[0];
          if (!feature || feature.geometry.type !== 'Point') return;
          const zoom = await (map?.getSource(SOURCE_ID) as GeoJSONSource).getClusterExpansionZoom(feature.properties.cluster_id);
          map?.easeTo({ center: feature.geometry.coordinates as [number, number], zoom });
        });
        for (const layer of ['stores', 'clusters']) {
          map.on('mouseenter', layer, () => map && (map.getCanvas().style.cursor = 'pointer'));
          map.on('mouseleave', layer, () => map && (map.getCanvas().style.cursor = ''));
        }

        if (pinned.length) {
          const bounds = new LngLatBounds();
          for (const s of pinned) bounds.extend([s.lng as number, s.lat as number]);
          map.fitBounds(bounds, { padding: 48, maxZoom: 14, duration: 0 });
        }
        setReadyMap(map);
      });
    });
    return () => {
      cancelled = true;
      dropPopup();
      map?.remove();
      setReadyMap(null);
    };
    // the map is rebuilt only when the set of pins changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinnedKey, theme]);

  useEffect(() => {
    const map = readyMap;
    const store = pinned.find((s) => s.id === selectedId);
    dropPopup();
    if (!map || !store) return;
    let cancelled = false;
    void import('maplibre-gl').then(({ Popup }) => {
      if (cancelled) return;
      // MapLibre's popup is white in both themes, so its text is the fixed dark ink
      const box = document.createElement('div');
      box.className = 'text-sm text-ink';
      const title = document.createElement('p');
      title.className = 'font-semibold';
      title.textContent = store.name;
      box.append(title);
      for (const line of [store.address, store.city, store.approximate ? t('approximate') : undefined]) {
        if (!line) continue;
        const p = document.createElement('p');
        p.textContent = line;
        box.append(p);
      }
      const popup = new Popup({ offset: 12, closeButton: false })
        .setLngLat([store.lng as number, store.lat as number])
        .setDOMContent(box)
        .addTo(map);
      popupRef.current = popup;
      popup.on('close', () => {
        if (popupRef.current === popup) onDismissRef.current(store.id);
      });
      map.flyTo({ center: [store.lng as number, store.lat as number], zoom: Math.max(map.getZoom(), SELECTED_ZOOM) });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, readyMap]);

  return <div ref={containerRef} className="h-80 w-full overflow-hidden rounded-card border border-line bg-photo lg:h-full lg:min-h-112" />;
};
