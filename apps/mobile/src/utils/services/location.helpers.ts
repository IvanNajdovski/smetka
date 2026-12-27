// North Macedonia's box, as POST /shop/plan accepts it (validation/shop-plan.ts)
export const isInMacedonia = (lat: number, lng: number) => lat >= 40 && lat <= 43 && lng >= 20 && lng <= 23.5;

/** rounded to ~100 m before it leaves the phone, like the site */
export const roundCoordinate = (n: number) => Math.round(n * 1000) / 1000;
