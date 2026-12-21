'use client';

import { useCallback, useEffect, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { useTranslations } from 'next-intl';
import useEmblaCarousel from 'embla-carousel-react';
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/20/solid';
import { PhotoIcon } from '@heroicons/react/24/outline';

import { resolveAssetUrl, resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { ownDragOnly } from '@/utils/helpers/carousel.helpers';

import type { IImageGalleryProps } from './image-gallery.types';

// photos sit on a light plate in both themes: they multiply onto it, so a
// white or near-white background melts into the plate; in dark mode the
// plate is inset with rounded corners, a framed photo in the dark card
const FRAME_CLASS = 'aspect-square bg-surface dark:p-2';
const PLATE_CLASS = 'h-full overflow-hidden bg-photo dark:rounded-control';
const IMAGE_CLASS = 'h-full w-full object-contain p-3 mix-blend-multiply select-none';
const ARROW_CLASS =
  'absolute top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-control border border-line bg-surface/90 text-ink-2 opacity-0 shadow-sm transition-opacity group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-teal disabled:hidden';

// a product card's photos, square: one image as it is; several on an Embla
// carousel that swipes (touch or mouse drag; the images aren't natively
// draggable, or the browser's image drag would win), with dots at the
// bottom and arrows that show on hover (the card is the hover group). Works inside other carousels: a drag here moves only
// this one.
export const ImageGallery = ({ images, alt, alts, href, onOpen, full = false, className = '' }: IImageGalleryProps) => {
  const t = useTranslations('Gallery');
  const [viewportRef, emblaApi] = useEmblaCarousel({ loop: true, watchDrag: ownDragOnly });
  const [selectedIndex, setSelectedIndex] = useState(0);

  const scrollTo = useCallback(
    (e: MouseEvent, index: number | 'prev' | 'next') => {
      e.preventDefault();
      e.stopPropagation();
      if (index === 'prev') emblaApi?.scrollPrev();
      else if (index === 'next') emblaApi?.scrollNext();
      else emblaApi?.scrollTo(index);
    },
    [emblaApi],
  );

  const src = full ? resolveAssetUrl : resolveThumbUrl;
  // a link around the photo (not the arrows or dots); Embla swallows the
  // click that ends a drag, so a swipe doesn't open the page
  const linked = (img: ReactNode, i: number) =>
    href ? (
      <Link
        href={href}
        onClick={onOpen}
        draggable={false}
        tabIndex={i === 0 ? undefined : -1}
        // the later photos have an empty alt (a screen reader hears the name
        // once), so their links carry the name themselves
        aria-label={i === 0 ? undefined : alt}
        className="block h-full"
      >
        {img}
      </Link>
    ) : (
      img
    );

  useEffect(() => {
    if (!emblaApi) return;
    const onSelect = () => setSelectedIndex(emblaApi.selectedScrollSnap());
    emblaApi.on('select', onSelect).on('reInit', onSelect);
    return () => {
      emblaApi.off('select', onSelect).off('reInit', onSelect);
    };
  }, [emblaApi]);

  if (images.length <= 1) {
    return (
      <div className={`${FRAME_CLASS} ${className}`}>
        <div className={PLATE_CLASS}>
          {images[0]
            ? linked(
                // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
                <img src={src(images[0])} alt={alt} loading="lazy" draggable={false} className={IMAGE_CLASS} />,
                0,
              )
            : (
                // no photo yet (a product only My products shows): a faint
                // placeholder on the plate (ink, as the plate is light in both themes)
                <div className="flex h-full items-center justify-center" aria-hidden>
                  <PhotoIcon className="size-1/3 text-ink/20" />
                </div>
              )}
        </div>
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-roledescription="carousel"
      aria-label={t('label', { alt, count: images.length })}
      className={`relative ${FRAME_CLASS} ${className}`}
    >
      <div ref={viewportRef} data-carousel className={PLATE_CLASS}>
        <div className="flex h-full touch-pan-y">
          {images.map((url, i) => (
            <div
              key={url}
              role="group"
              aria-roledescription="slide"
              aria-label={t('slide', { n: i + 1, count: images.length })}
              className="h-full min-w-0 shrink-0 grow-0 basis-full"
            >
              {linked(
                // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
                <img src={src(url)} alt={i === 0 ? alt : (alts?.[i] ?? '')} loading="lazy" draggable={false} className={IMAGE_CLASS} />,
                i,
              )}
            </div>
          ))}
        </div>
      </div>

      <button type="button" aria-label={t('previous')} onClick={(e) => scrollTo(e, 'prev')} className={`${ARROW_CLASS} left-2`}>
        <ChevronLeftIcon aria-hidden className="size-4" />
      </button>
      <button type="button" aria-label={t('next')} onClick={(e) => scrollTo(e, 'next')} className={`${ARROW_CLASS} right-2`}>
        <ChevronRightIcon aria-hidden className="size-4" />
      </button>

      {/* from sm each dot is a 24x24 px button (the smallest tap target);
          a phone's card photo is too narrow for those (88 px), so there the
          dots only show where you are and a swipe moves the photos */}
      <div className="absolute inset-x-0 bottom-0 flex justify-center dark:bottom-2">
        {images.map((url, i) => (
          <button
            key={url}
            type="button"
            aria-label={t('show', { n: i + 1 })}
            aria-current={i === selectedIndex}
            onClick={(e) => scrollTo(e, i)}
            className="hidden size-6 items-center justify-center sm:flex"
          >
            <span aria-hidden className={`block size-1.5 rounded-full transition-colors ${i === selectedIndex ? 'bg-ink' : 'bg-ink/30'}`} />
          </button>
        ))}
        <span aria-hidden className="flex gap-1 py-2 sm:hidden">
          {images.map((url, i) => (
            <span key={url} className={`block size-1.5 rounded-full transition-colors ${i === selectedIndex ? 'bg-ink' : 'bg-ink/30'}`} />
          ))}
        </span>
      </div>
    </div>
  );
};
