'use client';

import { useEffect, useRef, useState } from 'react';

import { LAZY_SECTION_ROOT_MARGIN, LAZY_SECTION_SCROLL_FRAMES } from './lazy-section.constants';
import type { ILazySectionProps } from './lazy-section.types';

// draws its children only once they come near the screen (or the address
// points at them): the home page's lower sections, so their code, queries
// and DOM don't weigh on the first load (Lighthouse, 2026-12-17)
export const LazySection = ({ anchorId, placeholderClassName = 'min-h-screen', children }: ILazySectionProps) => {
  const placeholderRef = useRef<HTMLDivElement>(null);
  const [isShown, setIsShown] = useState(false);
  const [scrollOnShow, setScrollOnShow] = useState(false);

  useEffect(() => {
    if (isShown) return;
    if (anchorId && window.location.hash === `#${anchorId}`) {
      const frame = requestAnimationFrame(() => {
        setScrollOnShow(true);
        setIsShown(true);
      });
      return () => cancelAnimationFrame(frame);
    }
    const node = placeholderRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setIsShown(true);
      },
      { rootMargin: LAZY_SECTION_ROOT_MARGIN },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [anchorId, isShown]);

  useEffect(() => {
    if (!isShown || !scrollOnShow || !anchorId) return;
    // the browser jumped to the placeholder before the section was there;
    // its code loads on its own, so wait for the id (up to ~2 s of frames)
    let frame = 0;
    let tries = 0;
    const scroll = () => {
      const target = document.getElementById(anchorId);
      if (target) target.scrollIntoView();
      else if (tries++ < LAZY_SECTION_SCROLL_FRAMES) frame = requestAnimationFrame(scroll);
    };
    frame = requestAnimationFrame(scroll);
    return () => cancelAnimationFrame(frame);
  }, [anchorId, isShown, scrollOnShow]);

  if (isShown) return <>{children}</>;
  return <div ref={placeholderRef} id={anchorId} aria-hidden className={placeholderClassName} />;
};
