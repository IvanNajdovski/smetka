import { z } from 'zod';

// The app reads the QR code on-device and sends the recognized text, or,
// with the user's consent, the photo for the server to read; never any
// parsing on the client. See
// services/api's receipts module (receipt-parser.helpers.ts) for why all
// structured parsing/validation lives server-side instead: one tested,
// authoritative parser rather than duplicating docs/receipt-format.md's
// regex logic in both Expo and NestJS.
/** a long receipt is photographed in parts, top to bottom */
export const MAX_RECEIPT_PHOTOS = 5;
/** all photos together, in base64 characters: under the API's 12 MB body limit */
export const MAX_RECEIPT_PHOTOS_LENGTH = 11_000_000;

export const uploadReceiptSchema = z.object({
  // raw QR payload bytes, base64-encoded — docs/receipt-format.md: "read as
  // bytes, not a decoded string" (trailing non-UTF8 bytes), so this can't
  // just be a plain string field.
  qrPayloadBase64: z.string().min(1),
  // one array entry per OCR-recognized line, in on-page order; may be empty
  // when the photo is sent instead
  ocrLines: z.array(z.string()).default([]),
  // the receipt photo (JPEG, base64), read on the server by a vision model
  // when the user agreed to it and RECEIPT_PHOTO_READ_ENABLED is on; never
  // stored. ~4.5 MB of base64 is a ~3.3 MB JPEG, far above the ~1 MB the
  // web sends (2000 px long side).
  photoJpegBase64: z.string().min(1).max(4_500_000).optional(),
  // the same two for a receipt in several photos (one works too), top to
  // bottom and overlapping: the server joins them and drops the repeated
  // lines (receipt-stitch.helpers.ts). `ocrLines` and `photoJpegBase64` stay
  // for apps installed before 2026-12-25
  ocrPages: z.array(z.array(z.string())).min(1).max(MAX_RECEIPT_PHOTOS).optional(),
  photosJpegBase64: z
    .array(z.string().min(1).max(4_500_000))
    .min(1)
    .max(MAX_RECEIPT_PHOTOS)
    .refine((photos) => photos.reduce((sum, photo) => sum + photo.length, 0) <= MAX_RECEIPT_PHOTOS_LENGTH, {
      message: 'The photos are too large together',
    })
    .optional(),
  // website scans: store the lines unmatched and unsaved; the client then
  // resolves them one by one (POST …/lines/:lineId/resolve) and saves
  draft: z.boolean().optional(),
}).refine((input) => input.ocrLines.length > 0 || input.photoJpegBase64 !== undefined
  || input.photosJpegBase64 !== undefined || input.ocrPages?.some((page) => page.length > 0), {
  message: 'Send the recognized lines or the photo',
  path: ['ocrLines'],
});
export type TUploadReceiptInput = z.input<typeof uploadReceiptSchema>;
export type TUploadReceipt = z.infer<typeof uploadReceiptSchema>;

// a Skopje calendar month, "2026-12"
const receiptMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

// GET /receipts query string. Query params arrive as strings, hence coerce.
export const listReceiptsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
  // a product, store or chain name; empty: no search
  q: z.string().trim().max(100).optional(),
  chainId: z.string().uuid().optional(),
  month: receiptMonthSchema.optional(),
});
export type TListReceiptsQueryInput = z.input<typeof listReceiptsQuerySchema>;
export type TListReceiptsQuery = z.infer<typeof listReceiptsQuerySchema>;

// POST /receipts/:id/lines/:lineId/match: the listing the user picked from
// the line's suggestions
export const matchReceiptLineSchema = z.object({
  silverProductId: z.string().uuid(),
});
export type TMatchReceiptLineInput = z.infer<typeof matchReceiptLineSchema>;

// POST /receipts/:id/save follows the matched products, bell off, but for
// `notFollowed`: the ones the user unticked, which are only counted
export const saveReceiptSchema = z.object({
  notFollowed: z.array(z.string().uuid()).max(500).default([]),
});
export type TSaveReceipt = z.infer<typeof saveReceiptSchema>;

// GET /receipts/:id/lines/:lineId/suggestions: `q` searches the store's
// catalogued products by name instead of suggesting from the printed text
export const lineSuggestionsQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
});
export type TLineSuggestionsQuery = z.infer<typeof lineSuggestionsQuerySchema>;

// GET /receipts/cost-over-time: all saved receipts, or one, weekly over the last
// `weeks` (53 by default: this week and the 52 before, so a full year's change)
export const costOverTimeQuerySchema = z.object({
  receiptId: z.string().uuid().optional(),
  weeks: z.coerce.number().int().min(4).max(104).default(53),
});
export type TCostOverTimeQuery = z.infer<typeof costOverTimeQuerySchema>;

// GET /receipts/spending/breakdown: one calendar month, "2026-12", or only its
// first days (what a month still running is compared with)
export const spendingBreakdownQuerySchema = z.object({
  month: receiptMonthSchema,
  days: z.coerce.number().int().min(1).max(31).optional(),
});
export type TSpendingBreakdownQuery = z.infer<typeof spendingBreakdownQuerySchema>;

// GET /receipts/spending/items: one category's products that month; without a
// category, the lines no category explains
export const spendingItemsQuerySchema = z.object({
  month: receiptMonthSchema,
  categoryId: z.string().uuid().optional(),
});
export type TSpendingItemsQuery = z.infer<typeof spendingItemsQuerySchema>;
