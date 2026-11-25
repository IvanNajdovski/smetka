'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import useEmblaCarousel from 'embla-carousel-react';
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/20/solid';

import { ownDragOnly } from '@/utils/helpers/carousel.helpers';

import { ProductCard } from '@/components/cards/product-card/product-card.component';

import type { IHighlightProductListProps } from './highlight-product-list.types';

const ARROW_CLASS =
  'absolute top-1/3 z-20 flex size-9 items-center justify-center rounded-control border border-line bg-surface text-ink-2 shadow-md transition-colors hover:border-ink-2/40 focus-visible:outline-2 focus-visible:outline-teal';

// the products backing one home-hero highlight, on their own Embla row
// inside the hero's carousel: drag or use the arrows (shown only when
// there's more that way); a drag here never moves the hero
export const HighlightProductList = ({ products }: IHighlightProductListProps) => {
  const t = useTranslations('Carousel');
  const [viewportRef, emblaApi] = useEmblaCarousel({ align: 'start', dragFree: true, containScroll: 'trimSnaps', watchDrag: ownDragOnly });
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const scrollPrev = useCallback(() => emblaApi?.scrollPrev(), [emblaApi]);
  const scrollNext = useCallback(() => emblaApi?.scrollNext(), [emblaApi]);

  useEffect(() => {
    if (!emblaApi) return;
    const onChange = () => {
      setCanPrev(emblaApi.canScrollPrev());
      setCanNext(emblaApi.canScrollNext());
    };
    onChange();
    emblaApi.on('select', onChange).on('reInit', onChange).on('scroll', onChange);
    return () => {
      emblaApi.off('select', onChange).off('reInit', onChange).off('scroll', onChange);
    };
  }, [emblaApi]);

  return (
    <div className="relative min-w-0 flex-1">
      <div ref={viewportRef} data-carousel className="overflow-hidden">
        <ul className="-ml-3 flex touch-pan-y select-none">
          {products.map((product) => (
            <li key={product.goldProductId} className="min-w-0 shrink-0 grow-0 basis-1/2 pl-3 sm:basis-1/3 lg:basis-1/4">
              <ProductCard product={product} showFollow={false} />
            </li>
          ))}
        </ul>
      </div>
      {canPrev ? (
        <button type="button" aria-label={t('previousProducts')} onClick={scrollPrev} className={`${ARROW_CLASS} -left-4`}>
          <ChevronLeftIcon aria-hidden className="size-5" />
        </button>
      ) : null}
      {canNext ? (
        <button type="button" aria-label={t('moreProducts')} onClick={scrollNext} className={`${ARROW_CLASS} -right-4`}>
          <ChevronRightIcon aria-hidden className="size-5" />
        </button>
      ) : null}
    </div>
  );
};
