// the location leaves the device rounded to ~100 m: enough to find the
// nearest stores, not the user's door
export const roundCoordinate = (value: number): number => Math.round(value * 1000) / 1000;
