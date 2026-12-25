/**
 * Fiscal code payload (a Data Matrix on most receipts, a QR on some) -> the base64 bytes `POST /receipts` expects
 * (`qrPayloadBase64`, see docs/receipt-format.md: "read as bytes, not a
 * decoded string").
 *
 * LIMITATION: expo-camera does not expose the raw QR bytes on either
 * platform (checked in expo-camera 57's source, 2026-10-01), for Data Matrix
 * as for QR. Its
 * `BarcodeScanningResult.data` is already a decoded string. Android's
 * hidden `raw` field is ML Kit's `rawValue`, or `String(rawBytes)`, which is
 * a lossy UTF-8 decode. So the receipt's trailing non-UTF8 bytes can't be
 * recovered exactly. What we can do:
 *
 * - Characters U+0000–U+00FF are written back as one byte each. If the
 *   scanner decoded the payload as ISO-8859-1 (the QR spec's default for
 *   byte mode without an ECI header), this gives back the original bytes
 *   exactly.
 * - Anything above U+00FF (e.g. U+FFFD from a lossy UTF-8 decode) is
 *   written as its UTF-8 bytes. The original byte is lost there.
 *
 * The ASCII prefix (the register's serial) comes through byte-for-byte
 * either way. The receipt number is in the first trailing bytes and usually
 * doesn't: the server then reads the printed one from the photo
 * (receipt-parser.helpers.ts `parseQrPayload`, `printedReceiptNumber`).
 */

const FISCAL_QR_PREFIX_RE = /^AC\d+AC\d+AC[A-Za-z0-9]+/;

/** True for a Macedonian fiscal receipt code (`AC{serial}AC{serial}AC{receiptNo}…`), so other codes in view can be ignored. */
export const isFiscalReceiptQr = (data: string): boolean => FISCAL_QR_PREFIX_RE.test(data);

/** See the module comment for why this isn't a plain UTF-8 encode. */
export const qrStringToBytes = (data: string): Uint8Array => {
  const bytes: number[] = [];
  for (const char of data) {
    const codePoint = char.codePointAt(0) ?? 0;
    if (codePoint <= 0xff) {
      bytes.push(codePoint);
    } else {
      bytes.push(...new TextEncoder().encode(char));
    }
  }
  return Uint8Array.from(bytes);
};

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

// hand-rolled rather than btoa(): btoa only takes a "binary string", and
// this keeps the helper free of any runtime-specific global so it runs the
// same in Hermes and in the Node test runner
export const bytesToBase64 = (bytes: Uint8Array): string => {
  let output = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    const triple = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    output += BASE64_ALPHABET[(triple >> 18) & 0x3f];
    output += BASE64_ALPHABET[(triple >> 12) & 0x3f];
    output += b === undefined ? '=' : BASE64_ALPHABET[(triple >> 6) & 0x3f];
    output += c === undefined ? '=' : BASE64_ALPHABET[triple & 0x3f];
  }
  return output;
};

const ASCII_PREFIX_RE = /^AC\d+AC\d+AC\d{8}/;
const REPLACEMENT_CHAR = '\uFFFD';

/**
 * Characters over U+00FF without a single U+FFFD mean some other decoding
 * (Shift-JIS and the like): those bytes would give a wrong receipt number,
 * so only the ASCII prefix is sent and the server takes the number from the
 * photo, as it does for a payload with U+FFFD in it.
 */
export const qrPayloadToBase64 = (data: string): string => {
  const isUnknownDecoding = !data.includes(REPLACEMENT_CHAR) && [...data].some((char) => (char.codePointAt(0) ?? 0) > 0xff);
  const payload = isUnknownDecoding ? (ASCII_PREFIX_RE.exec(data)?.[0] ?? data) : data;
  return bytesToBase64(qrStringToBytes(payload));
};
