import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';

export interface IFlyerPdfPageProps {
  doc: PDFDocumentProxy;
  /** 1-based, as pdf.js counts */
  pageNumber: number;
  /** the page's box in CSS pixels (the page is drawn to fit it) */
  width: number;
  height: number;
  /** "Page 3 of 18", for screen readers; omit for a decorative copy */
  label?: string;
  /** draw now (the open spread and the next one) instead of when near the screen (thumbnails) */
  isEager?: boolean;
  className?: string;
}
