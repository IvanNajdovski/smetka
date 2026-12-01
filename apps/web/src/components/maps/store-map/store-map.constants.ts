import { ThemeEnum } from '@/context/theme/Theme.context.types';

// OpenFreeMap: free OSM vector tiles, no key, allowed in production. Plain
// Positron in light mode and Dark in dark mode, so our pins and route stand out
export const MAP_STYLE_URLS: Record<ThemeEnum, string> = {
  [ThemeEnum.Light]: 'https://tiles.openfreemap.org/styles/positron',
  [ThemeEnum.Dark]: 'https://tiles.openfreemap.org/styles/dark',
};

// North Macedonia, for a chain with no pins yet
export const MK_BOUNDS: [[number, number], [number, number]] = [
  [20.45, 40.85],
  [23.04, 42.37],
];

// more pins than this cluster (Kipper has 165)
export const CLUSTER_ABOVE = 40;

export const SELECTED_ZOOM = 15;
