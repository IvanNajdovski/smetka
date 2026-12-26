/**
 * The receipt photo read by a vision model (Gemini), as printed lines for
 * parseReceiptBody. The model only copies the text; our parser builds the
 * items and checks the sums, which is what made it reliable: on 20 real
 * photos (KAM, Spar, Tinex, Stokomak, Vero, dm) copy + parser got every
 * line and total right, where the model building the items itself got half
 * and in-browser Tesseract none (2026-12-03).
 *
 * Off unless RECEIPT_PHOTO_READ_ENABLED=true and RECEIPT_GEMINI_API_KEY is
 * set: the key of a paid Gemini project. Development and tests fall back to
 * GEMINI_API_KEY, the free one; production takes only what the deploy passes
 * (for now the free key too, as the consent text says): there Google may use
 * the photos and have people read them.
 * The photo is sent to Google and never stored here.
 */

export const RECEIPT_PHOTO_PROMPT = `This is a photo of a fiscal receipt from North Macedonia (Cyrillic, Macedonian).
Transcribe every printed line, top to bottom, exactly as printed, one string per printed line; keep the columns of a line separated by three spaces.
The receipt font prints zero with a slash: it is 0, not 8 or 6. Copy letters as printed in Cyrillic; do not translate or correct.
Return only JSON: {"lines": ["...", "..."]}`;

/** Tried in order; each model gets RECEIPT_PHOTO_TRIES tries on 429/5xx. */
export const DEFAULT_RECEIPT_PHOTO_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
export const RECEIPT_PHOTO_TRIES = 2;
/** Per call; the whole read stays under Cloudflare's 100 s request limit. */
export const RECEIPT_PHOTO_TIMEOUT_MS = 25_000;
/**
 * Photos read in 24 hours: one account's, and everyone's together. Counted
 * in memory, so a restart starts over; the Gemini project's monthly spend
 * cap and prepaid credit are the hard stop (HTTP 402 or 429: read on the device).
 */
export const RECEIPT_PHOTOS_PER_USER = 20;
export const RECEIPT_PHOTOS_PER_SITE = 400;
export const RECEIPT_PHOTOS_WINDOW_MS = 24 * 60 * 60 * 1000;
const RETRY_STATUSES = new Set([429, 500, 502, 503, 504]);

export class ReceiptPhotoReadError extends Error {}

/** The paid key; outside production, the free one when there is no paid key. */
export const receiptPhotoKey = (env: NodeJS.ProcessEnv = process.env): string =>
  env.RECEIPT_GEMINI_API_KEY || (env.NODE_ENV === 'production' ? '' : env.GEMINI_API_KEY) || '';

export const isReceiptPhotoReadEnabled = (env: NodeJS.ProcessEnv = process.env): boolean =>
  env.RECEIPT_PHOTO_READ_ENABLED === 'true' && Boolean(receiptPhotoKey(env));

export const receiptPhotoModels = (env: NodeJS.ProcessEnv = process.env): string[] => {
  const listed = (env.RECEIPT_PHOTO_MODELS ?? '').split(',').map((m) => m.trim()).filter(Boolean);
  return listed.length > 0 ? listed : DEFAULT_RECEIPT_PHOTO_MODELS;
};

/** The model's answer as lines; throws when it isn't {"lines": [strings]}. */
export const parseModelLines = (text: string): string[] => {
  const json = /\{[\s\S]*\}/.exec(text)?.[0];
  if (!json) throw new ReceiptPhotoReadError('no JSON in the answer');
  const lines = (JSON.parse(json) as { lines?: unknown }).lines;
  if (!Array.isArray(lines)) throw new ReceiptPhotoReadError('no lines in the answer');
  return lines.filter((l): l is string => typeof l === 'string').map((l) => l.trim()).filter(Boolean);
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The photo's printed lines. Each model is tried RECEIPT_PHOTO_TRIES times
 * on an overload (the free tier answers 503 often), then the next model.
 */
export const readReceiptPhoto = async (
  jpegBase64: string,
  options: { env?: NodeJS.ProcessEnv; fetchImpl?: typeof fetch; retryDelayMs?: number } = {},
): Promise<string[]> => {
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? fetch;
  const retryDelayMs = options.retryDelayMs ?? 2_000;
  let lastError = 'not tried';
  for (const model of receiptPhotoModels(env)) {
    for (let attempt = 0; attempt < RECEIPT_PHOTO_TRIES; attempt += 1) {
      let response: Response;
      try {
        response = await fetchImpl(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-goog-api-key': receiptPhotoKey(env) },
            body: JSON.stringify({
              contents: [{ parts: [{ text: RECEIPT_PHOTO_PROMPT }, { inline_data: { mime_type: 'image/jpeg', data: jpegBase64 } }] }],
              generationConfig: { temperature: 0, responseMimeType: 'application/json' },
            }),
            signal: AbortSignal.timeout(RECEIPT_PHOTO_TIMEOUT_MS),
          },
        );
      } catch (error) {
        lastError = `${model}: ${error instanceof Error ? error.name : 'request failed'}`;
        break; // a timeout won't get faster on a retry: next model
      }
      if (!response.ok) {
        lastError = `${model}: HTTP ${response.status}`;
        if (RETRY_STATUSES.has(response.status) && attempt + 1 < RECEIPT_PHOTO_TRIES) {
          await sleep(retryDelayMs * (attempt + 1));
          continue;
        }
        break;
      }
      try {
        const data = (await response.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
        const lines = parseModelLines(data.candidates?.[0]?.content?.parts?.[0]?.text ?? '');
        if (lines.length > 0) return lines;
        lastError = `${model}: no lines`;
      } catch (error) {
        lastError = `${model}: ${error instanceof Error ? error.message : 'bad answer'}`;
      }
      break;
    }
  }
  throw new ReceiptPhotoReadError(lastError);
};
