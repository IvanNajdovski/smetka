import type { ILeafIconProps } from './leaf-icon.types';

// a leaf for plant-based badges (posno, vegan, vegetarian); heroicons has none.
// Takes the text color (currentColor), so badge tokens color it.
export const LeafIcon = ({ className = 'size-4' }: ILeafIconProps) => (
  <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden className={className}>
    <path d="M17.5 2.5c-6.6 0-11.5 2.6-12.9 7.2-.6 2-.3 3.9.6 5.3L3 17.2l1 1 2.2-2.2c1.4.9 3.3 1.2 5.3.6 4.6-1.4 7.2-6.3 7.2-12.9V2.5h-1.2Zm-6.6 10.3-3.6 3.6-1-1 3.6-3.6c1.3-1.3 3-2.4 5-3.1-.8 1.8-2.2 3.3-4 4.1Z" />
  </svg>
);
