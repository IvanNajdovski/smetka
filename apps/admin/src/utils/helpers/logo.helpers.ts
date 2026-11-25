/** the plate behind a brand, chain or maker logo: light in both themes, or
 *  dark for a logo drawn in light ink (`logoOnDark` from the API). Never the
 *  theme's own surface, which would hide dark logos in dark mode. */
export const logoPlateClass = (onDark?: boolean): string => (onDark ? 'bg-logo-plate-dark' : 'bg-logo-plate');
