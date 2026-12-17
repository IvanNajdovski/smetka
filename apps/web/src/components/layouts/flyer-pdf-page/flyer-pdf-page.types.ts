import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';

export interface IFlyerPdfPageProps {
  doc: PDFDocumentProxy;
  /** 1-based, as pdf.js counts */
  pageNumber: number;
  /** the page's shown width in CSS pixels */
  width: number;
  /** height / width of the page */
  aspect: number;
  /** "Page 3 of 18", for screen readers */
  label: string;
  /** called when the page crosses the middle of the screen */
  onCurrent: (pageNumber: number) => void;
}
