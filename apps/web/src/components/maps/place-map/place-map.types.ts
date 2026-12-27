export interface IPlaceMapProps {
  /** the pin or location in use, where the map opens */
  start?: { lat: number; lng: number };
  /** the area drawn around the pin */
  maxKm: number;
  /** the confirmed place, rounded like every position we save */
  onConfirm: (place: { lat: number; lng: number }) => void;
}
