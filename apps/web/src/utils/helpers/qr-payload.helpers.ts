/**
 * The fiscal code (a Data Matrix on most receipts, a QR on some) -> the
 * base64 bytes `POST /receipts` expects (`qrPayloadBase64`;
 * docs/receipt-format.md: "read as bytes, not a decoded string"). zxing-wasm
 * hands back the raw bytes, so nothing is lost; the server reads the
 * `AC{serial}AC{serial}AC{receiptNo}` prefix.
 */

const FISCAL_QR_PREFIX_RE = /^AC\d+AC\d+AC[A-Za-z0-9]+/;

/** True for a Macedonian fiscal receipt code, so other codes in the photo are ignored. */
export const isFiscalReceiptQr = (data: string): boolean => FISCAL_QR_PREFIX_RE.test(data);

export const bytesToBase64 = (bytes: ArrayLike<number>): string => {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i] & 0xff);
  return btoa(binary);
};
