'use client';

import { useEffect, useRef, useState } from 'react';
import type { RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs';

import { Skeleton } from '@smetka/ui';

import {
  FLYER_PAGE_CURRENT_MARGIN,
  FLYER_PAGE_DRAW_MARGIN,
  FLYER_PAGE_MAX_CANVAS_PIXELS,
  FLYER_PAGE_MAX_PIXEL_RATIO,
} from './flyer-pdf-page.constants';
import type { IFlyerPdfPageProps } from './flyer-pdf-page.types';

// One page of the flyer viewer: a box of the page's own shape, so the list
// has its full height before anything is drawn, and a canvas pdf.js draws
// into only while the page is near the screen (redrawn sharp on zoom).
export const FlyerPdfPage = ({ doc, pageNumber, width, aspect, label, onCurrent }: IFlyerPdfPageProps) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isNear, setIsNear] = useState(false);
  const [isDrawn, setIsDrawn] = useState(false);
  const height = Math.round(width * aspect);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return undefined;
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
  }, []);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) onCurrent(pageNumber);
      },
      { rootMargin: FLYER_PAGE_CURRENT_MARGIN },
    );
    observer.observe(box);
    return () => observer.disconnect();
  }, [onCurrent, pageNumber]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !width) return undefined;
    if (!isNear) {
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
      let scale = (width * ratio) / natural.width;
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
      setIsDrawn(true);
    };
    draw().catch(() => {
      // a cancelled render rejects; anything else leaves the skeleton
    });
    return () => {
      isCancelled = true;
      task?.cancel();
    };
  }, [doc, pageNumber, width, isNear]);

  return (
    <div
      ref={boxRef}
      role="img"
      aria-label={label}
      className="relative mx-auto overflow-hidden rounded-card border border-line bg-photo shadow-sm"
      style={{ width, height }}
    >
      {isDrawn ? null : <Skeleton className="absolute inset-0 rounded-none" />}
      <canvas ref={canvasRef} className="block size-full" />
    </div>
  );
};
