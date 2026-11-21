import type { UseEmblaCarouselType } from 'embla-carousel-react';

type TEmblaApi = NonNullable<UseEmblaCarouselType[1]>;

// Embla's watchDrag for carousels inside carousels (the hero > a highlight's
// products > a card's photos): each one drags only when the pointer went
// down inside its own viewport, not a nested one. Every viewport carries
// `data-carousel`.
export const ownDragOnly = (api: TEmblaApi, event: MouseEvent | TouchEvent): boolean =>
  (event.target as Element | null)?.closest('[data-carousel]') === api.rootNode();
