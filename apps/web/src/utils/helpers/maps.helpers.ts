// Google Maps directions to a store: by its coordinates when they're exact,
// else by chain, store name or address, and town (most stores' coordinates
// are only a town or neighbourhood)
export const directionsUrl = (store: {
  name: string;
  address?: string;
  city?: string;
  lat?: number;
  lng?: number;
  approximate?: boolean;
  chainName?: string;
}): string => {
  const exact = store.lat !== undefined && store.lng !== undefined && !store.approximate;
  const destination = exact
    ? `${store.lat},${store.lng}`
    : [store.chainName, store.address ?? store.name, store.city].filter(Boolean).join(', ');
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
};
