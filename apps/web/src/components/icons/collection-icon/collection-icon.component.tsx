import { COLLECTION_ICON_PATHS } from './collection-icon.constants';
import type { ICollectionIconProps } from './collection-icon.types';

// a seasonal collection's line icon; takes the text color (currentColor)
export const CollectionIcon = ({ slug, className = 'size-5' }: ICollectionIconProps) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
    {(COLLECTION_ICON_PATHS[slug] ?? COLLECTION_ICON_PATHS.posno).map((d) => (
      <path key={d} d={d} />
    ))}
  </svg>
);
