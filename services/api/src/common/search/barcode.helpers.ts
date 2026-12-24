// EAN-8, UPC-A, EAN-13 and GTIN-14
const BARCODE_RE = /^(?:\d{8}|\d{12,14})$/;

/** a search term that is a whole barcode: looked up exactly
 *  (landing.service.ts) and rate limited on its own (traffic.helpers.ts) */
export const isBarcode = (q: unknown): q is string => typeof q === 'string' && BARCODE_RE.test(q.trim());
