'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { useTranslations } from 'next-intl';
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  ArrowDownTrayIcon,
  ArrowLeftIcon,
  ArrowTopRightOnSquareIcon,
  ArrowsPointingInIcon,
  ArrowsPointingOutIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  MagnifyingGlassMinusIcon,
  MagnifyingGlassPlusIcon,
} from '@heroicons/react/20/solid';

import { Link } from '@/i18n/navigation';

import { FlyerPdfPage } from '@/components/layouts/flyer-pdf-page/flyer-pdf-page.component';

import {
  FLIP_BUTTON_CLASS,
  FLYER_DOUBLE_CLICK_ZOOM_INDEX,
  FLYER_RANGE_CHUNK_BYTES,
  FLYER_SPREAD_GAP,
  FLYER_SPREAD_MIN_WIDTH,
  FLYER_STAGE_PADDING,
  FLYER_SWIPE_MIN_PX,
  FLYER_THUMB_WIDTH,
  FLYER_ZOOM_STEPS,
  STAGE_BUTTON_CLASS,
  flyerWasmUrl,
  flyerWorkerUrl,
} from './flyer-viewer.constants';
import {
  canGoFullscreen,
  fitPage,
  flipKey,
  isFullscreenNow,
  nextSpread,
  pageFromHash,
  previousSpread,
  serverFalse,
  spreadPages,
  spreadStart,
  subscribeFullscreen,
  subscribeNothing,
} from './flyer-viewer.helpers';
import { FlyerViewerStatusEnum, type IFlyerViewerProps, type IStageSize } from './flyer-viewer.types';

// A chain's flyer as a flipbook (/chains/<slug>/flyers/<id>): on a dark
// stage, the cover alone and then two pages side by side on a wide screen,
// one page at a time on a narrow one, fitted to the stage. Flip with the
// side arrows, a swipe, the arrow keys or the thumbnail strip; double-click
// zooms in (then the stage scrolls), and full screen fills the display. The
// page is kept in the address (#page-5). pdf.js (loaded only here) reads the
// PDF in ranges, so the first page shows before a big catalog has arrived,
// and the next spread is drawn ahead, out of sight. A PDF that won't load
// offers the file and the chain's page instead.
export const FlyerViewer = ({ pdfSrc, label, validity, chainName, chainSlug, viewerUrl }: IFlyerViewerProps) => {
  const t = useTranslations('FlyerViewer');
  const isFullscreen = useSyncExternalStore(subscribeFullscreen, isFullscreenNow, serverFalse);
  const canFullscreen = useSyncExternalStore(subscribeNothing, canGoFullscreen, serverFalse);
  const rootRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const thumbsRef = useRef<HTMLOListElement>(null);
  const swipeRef = useRef<{ x: number; y: number } | null>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [aspects, setAspects] = useState<Record<number, number>>({});
  const [status, setStatus] = useState(FlyerViewerStatusEnum.Loading);
  const [page, setPage] = useState(1);
  const [zoomIndex, setZoomIndex] = useState(0);
  const [stage, setStage] = useState<IStageSize>({ width: 0, height: 0 });
  const zoom = FLYER_ZOOM_STEPS[zoomIndex];
  const isSpread = stage.width >= FLYER_SPREAD_MIN_WIDTH && stage.width > stage.height;
  const start = spreadStart(page, pageCount, isSpread);
  const shown = pageCount ? spreadPages(start, pageCount, isSpread) : [];
  const next = pageCount ? nextSpread(start, pageCount, isSpread) : null;
  const previous = pageCount ? previousSpread(start, pageCount, isSpread) : null;
  const upcoming = next ? spreadPages(next, pageCount, isSpread) : [];
  const defaultAspect = aspects[1] ?? Math.SQRT2;
  const innerWidth = Math.max(0, stage.width - 2 * FLYER_STAGE_PADDING);
  const innerHeight = Math.max(0, stage.height - 2 * FLYER_STAGE_PADDING);
  // the cover takes one page's room of a spread, so it's as tall as the rest
  const slots = isSpread ? 2 : 1;
  const slotWidth = (innerWidth - (slots - 1) * FLYER_SPREAD_GAP) / slots;
  const shownKey = [...shown, ...upcoming].join(',');
  const pageLabel =
    shown.length === 2
      ? t('pages', { from: shown[0], to: shown[1], count: pageCount })
      : t('pageOf', { page: start, count: pageCount });
  const shortLabel = shown.length === 2 ? `${shown[0]}–${shown[1]} / ${pageCount}` : `${start} / ${pageCount}`;

  const boxOf = (pageNumber: number) => {
    const box = fitPage(aspects[pageNumber] ?? defaultAspect, slotWidth, innerHeight);
    return { width: Math.floor(box.width * zoom), height: Math.floor(box.height * zoom) };
  };

  const goTo = useCallback((target: number | null) => {
    if (target === null) return;
    setPage(target);
    setZoomIndex(0);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void rootRef.current?.requestFullscreen?.();
  };

  const handlePointerDown = (event: ReactPointerEvent) => {
    swipeRef.current = zoomIndex === 0 ? { x: event.clientX, y: event.clientY } : null;
  };

  const handlePointerUp = (event: ReactPointerEvent) => {
    const from = swipeRef.current;
    swipeRef.current = null;
    if (!from) return;
    const dx = event.clientX - from.x;
    const dy = event.clientY - from.y;
    if (Math.abs(dx) < FLYER_SWIPE_MIN_PX || Math.abs(dx) < Math.abs(dy)) return;
    goTo(dx < 0 ? next : previous);
  };

  const handleDoubleClick = () => setZoomIndex((i) => (i === 0 ? FLYER_DOUBLE_CLICK_ZOOM_INDEX : 0));

  useEffect(() => {
    let isCancelled = false;
    let task: PDFDocumentLoadingTask | undefined;
    const load = async () => {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      if (isCancelled) return;
      pdfjs.GlobalWorkerOptions.workerSrc = flyerWorkerUrl(pdfjs.version);
      // ranges: pdf.js asks only for the parts the pages it draws need
      task = pdfjs.getDocument({
        url: pdfSrc,
        rangeChunkSize: FLYER_RANGE_CHUNK_BYTES,
        disableAutoFetch: true,
        wasmUrl: flyerWasmUrl(pdfjs.version),
      });
      const loaded = await task.promise;
      const cover = (await loaded.getPage(1)).getViewport({ scale: 1 });
      if (isCancelled) return;
      setDoc(loaded);
      setPageCount(loaded.numPages);
      setAspects({ 1: cover.height / cover.width });
      setPage(pageFromHash(window.location.hash) ?? 1);
      setStatus(FlyerViewerStatusEnum.Ready);
    };
    load().catch(() => {
      if (!isCancelled) setStatus(FlyerViewerStatusEnum.Failed);
    });
    return () => {
      isCancelled = true;
      // frees the document, or stops its download if it's still coming
      void task?.destroy();
    };
  }, [pdfSrc]);

  // each shown or upcoming page's own shape, once (most flyers have one)
  useEffect(() => {
    if (!doc || !shownKey) return undefined;
    let isCancelled = false;
    for (const pageNumber of shownKey.split(',').map(Number)) {
      doc
        .getPage(pageNumber)
        .then((p) => {
          if (isCancelled) return;
          const viewport = p.getViewport({ scale: 1 });
          const aspect = viewport.height / viewport.width;
          setAspects((prev) => (prev[pageNumber] === aspect ? prev : { ...prev, [pageNumber]: aspect }));
        })
        .catch(() => {});
    }
    return () => {
      isCancelled = true;
    };
  }, [doc, shownKey]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setStage((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const key = flipKey(event);
      if (!key || !pageCount) return;
      event.preventDefault();
      if (key === 'next') goTo(next);
      else if (key === 'previous') goTo(previous);
      else if (key === 'first') goTo(1);
      else goTo(pageCount);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goTo, next, previous, pageCount]);

  // the page in the address, so a shared link or a reload opens it there
  useEffect(() => {
    if (status !== FlyerViewerStatusEnum.Ready) return;
    window.history.replaceState(window.history.state, '', `#page-${start}`);
  }, [start, status]);

  // the strip follows the open spread (its own scroll only, never the page's)
  useEffect(() => {
    const strip = thumbsRef.current;
    const thumb = strip?.querySelector<HTMLElement>(`[data-page="${start}"]`);
    if (!strip || !thumb) return;
    strip.scrollTo({ left: thumb.offsetLeft - strip.clientWidth / 2 + thumb.clientWidth / 2, behavior: 'smooth' });
  }, [start, pageCount]);

  // zoomed in, start from the spread's middle top
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    scroller.scrollLeft = (scroller.scrollWidth - scroller.clientWidth) / 2;
    scroller.scrollTop = 0;
  }, [zoomIndex, start]);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6">
      <div className="pt-6 pb-4">
        <Link
          href={`/chains/${chainSlug}#flyers`}
          className="-my-1 inline-flex items-center gap-1 py-1 text-sm text-slate hover:text-foreground"
        >
          <ArrowLeftIcon aria-hidden className="size-4" />
          {t('back', { chain: chainName })}
        </Link>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">{t('title', { chain: chainName, label })}</h1>
        {validity ? <p className="mt-1 text-sm text-slate">{validity}</p> : null}
      </div>

      <section
        ref={rootRef}
        aria-label={t('viewer', { chain: chainName, label })}
        className={`flex flex-col overflow-hidden bg-ink text-paper ${isFullscreen ? 'h-dvh w-screen' : 'rounded-card shadow-xl'}`}
      >
        <div className="flex items-center gap-2 border-b border-paper/10 px-3 py-2">
          <span className="min-w-0 flex-1 truncate text-sm text-paper/80" aria-live="polite">
            {pageCount ? (
              <>
                <span className="sm:hidden">{shortLabel}</span>
                <span className="hidden sm:inline">{pageLabel}</span>
              </>
            ) : status === FlyerViewerStatusEnum.Loading ? (
              t('loading')
            ) : null}
          </span>
          <button
            type="button"
            onClick={() => setZoomIndex((i) => Math.max(0, i - 1))}
            disabled={zoomIndex === 0 || !doc}
            aria-label={t('zoomOut')}
            title={t('zoomOut')}
            className={STAGE_BUTTON_CLASS}
          >
            <MagnifyingGlassMinusIcon aria-hidden className="size-5" />
          </button>
          <span className="hidden w-11 text-center text-sm tabular-nums text-paper/70 sm:inline">{`${Math.round(zoom * 100)}%`}</span>
          <button
            type="button"
            onClick={() => setZoomIndex((i) => Math.min(FLYER_ZOOM_STEPS.length - 1, i + 1))}
            disabled={zoomIndex === FLYER_ZOOM_STEPS.length - 1 || !doc}
            aria-label={t('zoomIn')}
            title={t('zoomIn')}
            className={STAGE_BUTTON_CLASS}
          >
            <MagnifyingGlassPlusIcon aria-hidden className="size-5" />
          </button>
          {canFullscreen ? (
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? t('exitFullscreen') : t('fullscreen')}
              title={isFullscreen ? t('exitFullscreen') : t('fullscreen')}
              className={STAGE_BUTTON_CLASS}
            >
              {isFullscreen ? (
                <ArrowsPointingInIcon aria-hidden className="size-5" />
              ) : (
                <ArrowsPointingOutIcon aria-hidden className="size-5" />
              )}
            </button>
          ) : null}
          <a
            href={pdfSrc}
            download
            data-umami-event="flyer-download"
            data-umami-event-chain={chainName}
            aria-label={t('download')}
            title={t('download')}
            className={STAGE_BUTTON_CLASS}
          >
            <ArrowDownTrayIcon aria-hidden className="size-5" />
          </a>
          <a
            href={viewerUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t('original', { chain: chainName })}
            title={t('original', { chain: chainName })}
            className={STAGE_BUTTON_CLASS}
          >
            <ArrowTopRightOnSquareIcon aria-hidden className="size-5" />
          </a>
        </div>

        <div
          ref={stageRef}
          className={`relative ${isFullscreen ? 'min-h-0 flex-1' : 'h-[calc(100dvh-20rem)] max-h-[1100px] min-h-[380px]'}`}
        >
          <div
            ref={scrollerRef}
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
            onPointerCancel={() => {
              swipeRef.current = null;
            }}
            onDoubleClick={handleDoubleClick}
            className={`absolute inset-0 select-none ${zoomIndex > 0 ? 'cursor-zoom-out overflow-auto' : 'cursor-zoom-in touch-pan-y overflow-hidden'}`}
          >
            <div
              className="flex min-h-full w-max min-w-full items-center justify-center"
              style={{ padding: FLYER_STAGE_PADDING, gap: FLYER_SPREAD_GAP }}
            >
              {status === FlyerViewerStatusEnum.Loading ? (
                <div className="animate-pulse bg-paper/10" style={fitPage(Math.SQRT2, slotWidth, innerHeight)} />
              ) : null}
              {status === FlyerViewerStatusEnum.Failed ? (
                <div className="max-w-md p-6 text-center text-sm text-paper/80">
                  <p>{t('failed')}</p>
                  <p className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-2">
                    <a href={pdfSrc} className="-my-1 py-1 font-medium text-paper underline-offset-2 hover:underline">
                      {t('openPdf')}
                    </a>
                    <a
                      href={viewerUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="-my-1 py-1 font-medium text-paper underline-offset-2 hover:underline"
                    >
                      {t('original', { chain: chainName })}
                    </a>
                  </p>
                </div>
              ) : null}
              {doc && stage.width
                ? shown.map((pageNumber) => (
                    <FlyerPdfPage
                      key={pageNumber}
                      doc={doc}
                      pageNumber={pageNumber}
                      {...boxOf(pageNumber)}
                      label={t('pageOf', { page: pageNumber, count: pageCount })}
                      isEager
                      className="shadow-2xl"
                    />
                  ))
                : null}
            </div>
          </div>
          {doc && stage.width ? (
            <div aria-hidden className="pointer-events-none invisible absolute top-0 left-0 overflow-hidden">
              {upcoming.map((pageNumber) => (
                <FlyerPdfPage key={pageNumber} doc={doc} pageNumber={pageNumber} {...boxOf(pageNumber)} isEager />
              ))}
            </div>
          ) : null}
          {previous !== null && zoomIndex === 0 ? (
            <button
              type="button"
              onClick={() => goTo(previous)}
              aria-label={t('previous')}
              title={t('previous')}
              className={`${FLIP_BUTTON_CLASS} left-2 sm:left-3`}
            >
              <ChevronLeftIcon aria-hidden className="size-6" />
            </button>
          ) : null}
          {next !== null && zoomIndex === 0 ? (
            <button
              type="button"
              onClick={() => goTo(next)}
              aria-label={t('next')}
              title={t('next')}
              className={`${FLIP_BUTTON_CLASS} right-2 sm:right-3`}
            >
              <ChevronRightIcon aria-hidden className="size-6" />
            </button>
          ) : null}
        </div>

        {doc && pageCount > 1 ? (
          <ol ref={thumbsRef} aria-label={t('thumbnails')} className="flex gap-1.5 overflow-x-auto border-t border-paper/10 px-3 py-2">
            {Array.from({ length: pageCount }, (_, i) => i + 1).map((pageNumber) => {
              const isOpen = shown.includes(pageNumber);
              return (
                <li key={pageNumber} className="shrink-0">
                  <button
                    type="button"
                    data-page={pageNumber}
                    onClick={() => goTo(spreadStart(pageNumber, pageCount, isSpread))}
                    aria-label={t('goToPage', { page: pageNumber })}
                    aria-current={isOpen ? 'page' : undefined}
                    className={`flex flex-col items-center gap-1 rounded-chip p-1 text-[11px] tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-teal ${isOpen ? 'bg-paper/15 text-paper' : 'text-paper/55 hover:bg-paper/5 hover:text-paper'}`}
                  >
                    <FlyerPdfPage
                      doc={doc}
                      pageNumber={pageNumber}
                      width={FLYER_THUMB_WIDTH}
                      height={Math.round(FLYER_THUMB_WIDTH * (aspects[pageNumber] ?? defaultAspect))}
                      className={isOpen ? 'ring-2 ring-teal' : ''}
                    />
                    {pageNumber}
                  </button>
                </li>
              );
            })}
          </ol>
        ) : null}
      </section>
    </div>
  );
};
