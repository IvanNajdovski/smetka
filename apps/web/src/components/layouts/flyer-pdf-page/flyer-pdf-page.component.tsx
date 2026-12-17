'use client';

import { useEffect, useRef, useState } from 'react';
import type { RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs';

import { Skeleton } from '@smetka/ui';

import { FLYER_PAGE_DRAW_MARGIN, FLYER_PAGE_MAX_CANVAS_PIXELS, FLYER_PAGE_MAX_PIXEL_RATIO } from './flyer-pdf-page.constants';
import { inThumbQueue } from './flyer-pdf-page.helpers';
import type { IFlyerPdfPageProps } from './flyer-pdf-page.types';

// One PDF page on paper, drawn by pdf.js into a canvas sized to its box
// (sharp on high-density screens, redrawn when the box changes, as on zoom).
// The flipbook's open spread draws at once (`isEager`); thumbnails draw only
// near the screen, one at a time, and empty their canvas when far off. After
// drawing, the page's decoded images are released (`page.cleanup()`). Until drawn, a
// skeleton holds the page's place.
export const FlyerPdfPage = ({ doc, pageNumber, width, height, label, isEager = false, className = '' }: IFlyerPdfPageProps) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isNear, setIsNear] = useState(false);
  const [isDrawn, setIsDrawn] = useState(false);
  const shouldDraw = isEager || isNear;

  useEffect(() => {
    const box = boxRef.current;
    if (!box || isEager) return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsNear(entry.isIntersecting);
        // its pixels are freed below, so it shows the skeleton when it's back
        if (!entry.isIntersecting) setIsDrawn(false);
      },
      { rootMargin: FLYER_PAGE_DRAW_MARGIN },
    );
    observer.observe(box);
    return () => observer.disconnect();
  }, [isEager]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !width || !height) return undefined;
    if (!shouldDraw) {
      // free the pixels of a page far off screen
      canvas.width = 0;
      canvas.height = 0;
      return undefined;
    }
    let isCancelled = false;
    let task: RenderTask | undefined;
    const draw = async () => {
      const page = await doc.getPage(pageNumber);
      if (isCancelled) return;
      const natural = page.getViewport({ scale: 1 });
      const ratio = Math.min(window.devicePixelRatio || 1, FLYER_PAGE_MAX_PIXEL_RATIO);
      // fit the page into the box, keeping its shape
      let scale = (Math.min(width / natural.width, height / natural.height) || 1) * ratio;
      const pixels = natural.width * natural.height * scale * scale;
      if (pixels > FLYER_PAGE_MAX_CANVAS_PIXELS) scale *= Math.sqrt(FLYER_PAGE_MAX_CANVAS_PIXELS / pixels);
      const viewport = page.getViewport({ scale });
      // draw off screen, then swap in, so a zoom doesn't blank the page meanwhile
      const offscreen = document.createElement('canvas');
      offscreen.width = Math.floor(viewport.width);
      offscreen.height = Math.floor(viewport.height);
      task = page.render({ canvas: offscreen, viewport });
      await task.promise;
      if (isCancelled) return;
      canvas.width = offscreen.width;
      canvas.height = offscreen.height;
      canvas.getContext('2d')?.drawImage(offscreen, 0, 0);
      offscreen.width = 0;
      // drop the page's decoded images (pdf.js keeps them, ~20 MB a page)
      page.cleanup();
      setIsDrawn(true);
    };
    (isEager ? draw() : inThumbQueue(() => (isCancelled ? Promise.resolve() : draw()))).catch(() => {
      // a cancelled render rejects; anything else leaves the skeleton
    });
    return () => {
      isCancelled = true;
      task?.cancel();
    };
  }, [doc, pageNumber, width, height, shouldDraw, isEager]);

  return (
    <div
      ref={boxRef}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`relative shrink-0 overflow-hidden bg-paper ${className}`}
      style={{ width, height }}
    >
      {isDrawn ? null : <Skeleton className="absolute inset-0 rounded-none" />}
      <canvas ref={canvasRef} className="block size-full" />
    </div>
  );
};
