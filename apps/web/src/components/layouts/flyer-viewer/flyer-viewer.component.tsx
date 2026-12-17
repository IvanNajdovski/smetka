'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  ArrowDownTrayIcon,
  ArrowLeftIcon,
  ArrowTopRightOnSquareIcon,
  MagnifyingGlassMinusIcon,
  MagnifyingGlassPlusIcon,
} from '@heroicons/react/20/solid';

import { Link } from '@/i18n/navigation';

import { FlyerPdfPage } from '@/components/layouts/flyer-pdf-page/flyer-pdf-page.component';

import { FLYER_PAGE_MAX_WIDTH, FLYER_ZOOM_STEPS, TOOLBAR_BUTTON_CLASS, flyerWasmUrl, flyerWorkerUrl } from './flyer-viewer.constants';
import { FlyerViewerStatusEnum, type IFlyerViewerProps } from './flyer-viewer.types';

// A chain's flyer on our own page (/chains/<slug>/flyers/<id>): its pages one
// under the other, drawn by pdf.js (loaded only here) as they near the
// screen, with a sticky bar for the page count, zoom, download and the
// chain's own copy. Zoomed in, the pages scroll sideways inside the column,
// never the page itself. A PDF that won't load offers the file and the
// chain's page instead.
export const FlyerViewer = ({ pdfSrc, label, validity, chainName, chainSlug, viewerUrl }: IFlyerViewerProps) => {
  const t = useTranslations('FlyerViewer');
  const frameRef = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [aspects, setAspects] = useState<number[]>([]);
  const [status, setStatus] = useState(FlyerViewerStatusEnum.Loading);
  const [zoomIndex, setZoomIndex] = useState(0);
  const [current, setCurrent] = useState(1);
  const [frameWidth, setFrameWidth] = useState(0);
  const zoom = FLYER_ZOOM_STEPS[zoomIndex];
  const pageWidth = Math.round(Math.min(frameWidth, FLYER_PAGE_MAX_WIDTH) * zoom);
  const pageCount = aspects.length;

  const handleCurrent = useCallback((pageNumber: number) => setCurrent(pageNumber), []);

  useEffect(() => {
    let isCancelled = false;
    let task: PDFDocumentLoadingTask | undefined;
    const load = async () => {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      if (isCancelled) return;
      pdfjs.GlobalWorkerOptions.workerSrc = flyerWorkerUrl(pdfjs.version);
      // one plain download (Cloudflare caches the whole .pdf), no range requests
      task = pdfjs.getDocument({ url: pdfSrc, disableRange: true, wasmUrl: flyerWasmUrl(pdfjs.version) });
      const loaded = await task.promise;
      const shapes = await Promise.all(
        Array.from({ length: loaded.numPages }, async (_, i) => {
          const viewport = (await loaded.getPage(i + 1)).getViewport({ scale: 1 });
          return viewport.height / viewport.width;
        }),
      );
      if (isCancelled) return;
      setDoc(loaded);
      setAspects(shapes);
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

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return undefined;
    const observer = new ResizeObserver(() => setFrameWidth(frame.clientWidth));
    observer.observe(frame);
    setFrameWidth(frame.clientWidth);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-12 sm:px-6">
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

      <div className="sticky top-0 z-10 -mx-4 mb-4 flex items-center gap-2 border-b border-line bg-background/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6">
        <span className="min-w-0 flex-1 truncate text-sm text-ink-2" aria-live="polite">
          {pageCount ? (
            <>
              <span className="sm:hidden">{`${current} / ${pageCount}`}</span>
              <span className="hidden sm:inline">{t('pageOf', { page: current, count: pageCount })}</span>
            </>
          ) : (
            t('loading')
          )}
        </span>
        <button
          type="button"
          onClick={() => setZoomIndex((i) => Math.max(0, i - 1))}
          disabled={zoomIndex === 0 || status !== FlyerViewerStatusEnum.Ready}
          aria-label={t('zoomOut')}
          title={t('zoomOut')}
          className={TOOLBAR_BUTTON_CLASS}
        >
          <MagnifyingGlassMinusIcon aria-hidden className="size-5" />
        </button>
        <span className="w-12 text-center text-sm tabular-nums text-ink-2">{`${Math.round(zoom * 100)}%`}</span>
        <button
          type="button"
          onClick={() => setZoomIndex((i) => Math.min(FLYER_ZOOM_STEPS.length - 1, i + 1))}
          disabled={zoomIndex === FLYER_ZOOM_STEPS.length - 1 || status !== FlyerViewerStatusEnum.Ready}
          aria-label={t('zoomIn')}
          title={t('zoomIn')}
          className={TOOLBAR_BUTTON_CLASS}
        >
          <MagnifyingGlassPlusIcon aria-hidden className="size-5" />
        </button>
        <a
          href={pdfSrc}
          download
          data-umami-event="flyer-download"
          data-umami-event-chain={chainName}
          aria-label={t('download')}
          title={t('download')}
          className={TOOLBAR_BUTTON_CLASS}
        >
          <ArrowDownTrayIcon aria-hidden className="size-5" />
        </a>
        <a
          href={viewerUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t('original', { chain: chainName })}
          title={t('original', { chain: chainName })}
          className={TOOLBAR_BUTTON_CLASS}
        >
          <ArrowTopRightOnSquareIcon aria-hidden className="size-5" />
        </a>
      </div>

      <div ref={frameRef} className="w-full overflow-x-auto">
        {status === FlyerViewerStatusEnum.Failed ? (
          <div className="rounded-card border border-line bg-surface p-6 text-sm text-ink-2">
            <p>{t('failed')}</p>
            <p className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
              <a href={pdfSrc} className="-my-1 py-1 font-medium text-teal hover:underline">
                {t('openPdf')}
              </a>
              <a href={viewerUrl} target="_blank" rel="noopener noreferrer" className="-my-1 py-1 font-medium text-teal hover:underline">
                {t('original', { chain: chainName })}
              </a>
            </p>
          </div>
        ) : null}
        {status === FlyerViewerStatusEnum.Loading ? (
          <div
            className="mx-auto aspect-[1/1.41] animate-pulse rounded-card bg-ink-2/10"
            style={{ maxWidth: FLYER_PAGE_MAX_WIDTH }}
          />
        ) : null}
        {doc && pageWidth ? (
          <ol className="flex flex-col gap-4" style={{ width: Math.max(pageWidth, frameWidth) }}>
            {aspects.map((aspect, i) => (
              <li key={i + 1}>
                <FlyerPdfPage
                  doc={doc}
                  pageNumber={i + 1}
                  width={pageWidth}
                  aspect={aspect}
                  label={t('pageOf', { page: i + 1, count: pageCount })}
                  onCurrent={handleCurrent}
                />
              </li>
            ))}
          </ol>
        ) : null}
      </div>
    </div>
  );
};
