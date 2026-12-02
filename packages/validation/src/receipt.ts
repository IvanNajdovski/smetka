import { z } from 'zod';

// The mobile app does OCR/QR-scan on-device and sends only the raw
// recognized text — no photo upload, no parsing on the client. See
// services/api's receipts module (receipt-parser.helpers.ts) for why all
// structured parsing/validation lives server-side instead: one tested,
// authoritative parser rather than duplicating docs/receipt-format.md's
// regex logic in both Expo and NestJS.
export const uploadReceiptSchema = z.object({
  // raw QR payload bytes, base64-encoded — docs/receipt-format.md: "read as
  // bytes, not a decoded string" (trailing non-UTF8 bytes), so this can't
  // just be a plain string field.
  qrPayloadBase64: z.string().min(1),
  // one array entry per OCR-recognized line, in on-page order
  ocrLines: z.array(z.string()).min(1),
  // website scans: store the lines unmatched and unsaved; the client then
  // resolves them one by one (POST …/lines/:lineId/resolve) and saves
  draft: z.boolean().optional(),
});
export type TUploadReceiptInput = z.infer<typeof uploadReceiptSchema>;

// GET /receipts query string. Query params arrive as strings, hence coerce.
export const listReceiptsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});
export type TListReceiptsQueryInput = z.input<typeof listReceiptsQuerySchema>;
export type TListReceiptsQuery = z.infer<typeof listReceiptsQuerySchema>;

// POST /receipts/:id/lines/:lineId/match: the listing the user picked from
// the line's suggestions
export const matchReceiptLineSchema = z.object({
  silverProductId: z.string().uuid(),
});
export type TMatchReceiptLineInput = z.infer<typeof matchReceiptLineSchema>;

// GET /receipts/:id/lines/:lineId/suggestions: `q` searches the store's
// catalogued products by name instead of suggesting from the printed text
export const lineSuggestionsQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
});
export type TLineSuggestionsQuery = z.infer<typeof lineSuggestionsQuerySchema>;

// GET /receipts/cost-over-time: all saved receipts, or one, weekly over the last `weeks`
export const costOverTimeQuerySchema = z.object({
  receiptId: z.string().uuid().optional(),
  weeks: z.coerce.number().int().min(4).max(104).default(52),
});
export type TCostOverTimeQuery = z.infer<typeof costOverTimeQuerySchema>;
