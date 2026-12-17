export enum FlyerViewerStatusEnum {
  Loading = 'loading',
  Ready = 'ready',
  Failed = 'failed',
}

export interface IFlyerViewerProps {
  /** what pdf.js reads: same origin (flyerPdfSrc) */
  pdfSrc: string;
  /** the flyer's name without dates, e.g. "Каталог Охрид" */
  label: string;
  /** "Valid 16.11.–22.11.", when the chain prints dates */
  validity?: string;
  chainName: string;
  chainSlug: string;
  /** the chain's own page for the flyer */
  viewerUrl: string;
}

export interface IStageSize {
  width: number;
  height: number;
}
