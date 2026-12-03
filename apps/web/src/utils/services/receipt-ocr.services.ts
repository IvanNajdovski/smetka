import { groupOcrPiecesIntoRows } from '@/utils/helpers/ocr-rows.helpers';
import {
  DATE_ROW_BANDS,
  DATE_ROW_SCALE,
  DATE_ROW_WHITELIST,
  dateRowBand,
  findTimeWord,
  voteDateReadings,
} from '@/utils/helpers/ocr-date.helpers';
import type { IOcrPiece } from '@/utils/helpers/ocr-rows.helpers';
import { bytesToBase64, isFiscalReceiptQr } from '@/utils/helpers/qr-payload.helpers';

export enum ReceiptOcrStageEnum {
  Qr = 'qr',
  Loading = 'loading',
  Reading = 'reading',
}

export interface IReceiptOcrResult {
  /** null when no fiscal code (Data Matrix or QR) could be read */
  qrPayloadBase64: string | null;
  lines: string[];
}

export type TReceiptOcrProgress = (stage: ReceiptOcrStageEnum, share: number) => void;

// fiscal code tries: the whole photo, then its lower half (the code is
// printed at the bottom) at full size, where its modules are biggest
const CODE_TRIES: { maxSide: number; bottomHalf?: boolean }[] = [
  { maxSide: 2400 },
  { maxSide: 4000, bottomHalf: true },
  { maxSide: 1200 },
];
// zxing-wasm's reader, served from public/zxing/ (scripts/copy-zxing-wasm.mjs)
// instead of its jsDelivr default; keep the version in step with package.json
const ZXING_WASM_URL = '/zxing/zxing_reader-2.2.4.wasm';
// the photo sent for the server's read: 2000 px kept every line legible in
// the 20-photo test (2026-12-03)
const PHOTO_MAX_SIDE = 2000;
const PHOTO_JPEG_QUALITY = 0.85;

const loadImage = (file: Blob): Promise<ImageBitmap> => createImageBitmap(file);

interface IRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const drawRect = (image: ImageBitmap, rect: IRect, maxSide: number) => {
  const scale = Math.min(1, maxSide / Math.max(rect.w, rect.h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(rect.w * scale));
  canvas.height = Math.max(1, Math.round(rect.h * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('No canvas');
  ctx.drawImage(image, rect.x, rect.y, rect.w, rect.h, 0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
};

const drawScaled = (image: ImageBitmap, maxSide: number, bottomHalf = false) => {
  const y = bottomHalf ? Math.floor(image.height / 2) : 0;
  return drawRect(image, { x: 0, y, w: image.width, h: image.height - y }, maxSide);
};

const luma = (d: Uint8ClampedArray, i: number) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];

// the photo is shrunk to this for finding the paper
const PAPER_PROBE_SIDE = 600;
// the paper is read at about this width (receipts are ~40 characters wide,
// so ~35 px per character, which Tesseract reads best) ...
const OCR_TARGET_WIDTH = 1400;
// ... unless that makes it taller than this
const OCR_MAX_HEIGHT = 7000;
// the deskew probe's width, and the angles it tries (degrees)
const SKEW_PROBE_WIDTH = 800;
const SKEW_MAX_DEGREES = 6;
const SKEW_STEP_DEGREES = 0.25;

interface IPaper {
  // the paper's box in the photo
  rect: IRect;
  // which probe pixels are paper (dilated by one), PAPER_PROBE_SIDE scale
  mask: Uint8Array;
  probeWidth: number;
  probeHeight: number;
}

// a 5x5 dilation (or erosion) of a 0/1 mask
const morph = (src: Uint8Array, w: number, h: number, dilate: boolean, radius = 2) => {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let v = dilate ? 0 : 1;
      for (let dy = -radius; dy <= radius && v === (dilate ? 0 : 1); dy += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          const yy = y + dy;
          const xx = x + dx;
          const p = yy < 0 || yy >= h || xx < 0 || xx >= w ? 0 : src[yy * w + xx];
          if (dilate && p) {
            v = 1;
            break;
          }
          if (!dilate && !p) {
            v = 0;
            break;
          }
        }
      }
      out[y * w + x] = v;
    }
  }
  return out;
};

/**
 * The receipt's paper: the largest patch of bright, colourless pixels (the
 * printed text closed over), found on a small copy of the photo. Tesseract
 * reads a wooden table, a rug or a shadow next to the receipt as junk rows,
 * so everything outside this patch is painted white before reading. null
 * when no patch is big enough (the photo is then read whole).
 */
const findPaper = (image: ImageBitmap): IPaper | null => {
  const { canvas, ctx } = drawScaled(image, PAPER_PROBE_SIDE);
  const w = canvas.width;
  const h = canvas.height;
  const n = w * h;
  const d = ctx.getImageData(0, 0, w, h).data;
  const level = new Float32Array(n);
  for (let i = 0; i < n; i += 1) level[i] = luma(d, i * 4);
  const sorted = Float32Array.from(level).sort();
  // halfway between the median and the brightest few, never in the dark
  const cut = Math.max(110, (sorted[n >> 1] + sorted[Math.floor(n * 0.97)]) / 2);
  const on = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    const r = d[i * 4];
    const g = d[i * 4 + 1];
    const b = d[i * 4 + 2];
    on[i] = level[i] > cut && Math.max(r, g, b) - Math.min(r, g, b) < 45 ? 1 : 0;
  }
  const closed = morph(morph(on, w, h, true), w, h, false);

  // the largest 4-connected patch
  const label = new Int32Array(n).fill(-1);
  let best = -1;
  let bestSize = 0;
  const stack: number[] = [];
  for (let i = 0; i < n; i += 1) {
    if (!closed[i] || label[i] >= 0) continue;
    let size = 0;
    label[i] = i;
    stack.push(i);
    while (stack.length) {
      const p = stack.pop()!;
      size += 1;
      const x = p % w;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
        if (q >= 0 && q < n && closed[q] && label[q] < 0) {
          label[q] = i;
          stack.push(q);
        }
      }
    }
    if (size > bestSize) {
      bestSize = size;
      best = i;
    }
  }
  if (bestSize < n * 0.03) return null;

  const keep = new Uint8Array(n);
  let x0 = w;
  let y0 = h;
  let x1 = 0;
  let y1 = 0;
  for (let i = 0; i < n; i += 1) {
    if (label[i] !== best) continue;
    keep[i] = 1;
    const x = i % w;
    const y = (i / w) | 0;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  const k = image.width / w;
  const x = Math.max(0, Math.floor((x0 - 1) * k));
  const y = Math.max(0, Math.floor((y0 - 1) * k));
  return {
    rect: {
      x,
      y,
      w: Math.min(image.width - x, Math.ceil((x1 - x0 + 3) * k)),
      h: Math.min(image.height - y, Math.ceil((y1 - y0 + 3) * k)),
    },
    mask: morph(keep, w, h, true, 1),
    probeWidth: w,
    probeHeight: h,
  };
};

// greyscale, stretched so the darkest 1% is black and the brightest 1% white
const toGreyscale = (canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D) => {
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = pixels.data;
  const histogram = new Array<number>(256).fill(0);
  for (let i = 0; i < d.length; i += 4) histogram[Math.round(luma(d, i))] += 1;
  const total = d.length / 4;
  let low = 0;
  for (let seen = 0; low < 255 && seen + histogram[low] < total * 0.01; low += 1) seen += histogram[low];
  let high = 255;
  for (let seen = 0; high > low && seen + histogram[high] < total * 0.01; high -= 1) seen += histogram[high];
  const range = Math.max(1, high - low);
  for (let i = 0; i < d.length; i += 4) {
    const y = Math.min(255, Math.max(0, ((luma(d, i) - low) * 255) / range));
    d[i] = d[i + 1] = d[i + 2] = y;
  }
  ctx.putImageData(pixels, 0, 0);
};

/**
 * The text's tilt in degrees (negative: rows rise to the right). Ink is a
 * pixel clearly darker than its 15 px neighbourhood; the angle whose row
 * profile of ink is sharpest wins.
 */
const findSkew = (source: HTMLCanvasElement): number => {
  const scale = Math.min(1, SKEW_PROBE_WIDTH / source.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return 0;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const w = canvas.width;
  const h = canvas.height;
  const d = ctx.getImageData(0, 0, w, h).data;
  // integral image for box means
  const integral = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y += 1) {
    let row = 0;
    for (let x = 0; x < w; x += 1) {
      row += d[(y * w + x) * 4];
      integral[(y + 1) * (w + 1) + x + 1] = integral[y * (w + 1) + x + 1] + row;
    }
  }
  const r = 7;
  const ink: number[] = [];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const xa = Math.max(0, x - r);
      const xb = Math.min(w, x + r + 1);
      const ya = Math.max(0, y - r);
      const yb = Math.min(h, y + r + 1);
      const sum =
        integral[yb * (w + 1) + xb] - integral[ya * (w + 1) + xb] - integral[yb * (w + 1) + xa] + integral[ya * (w + 1) + xa];
      if (d[(y * w + x) * 4] < sum / ((xb - xa) * (yb - ya)) - 30) ink.push(x, y);
    }
  }
  let best = 0;
  let bestScore = -1;
  const rows = new Float64Array(h * 2);
  for (let angle = -SKEW_MAX_DEGREES; angle <= SKEW_MAX_DEGREES + 1e-9; angle += SKEW_STEP_DEGREES) {
    const t = Math.tan((angle * Math.PI) / 180);
    rows.fill(0);
    for (let i = 0; i < ink.length; i += 2) {
      const yy = Math.round(ink[i + 1] - (ink[i] - w / 2) * t) + (h >> 1);
      if (yy >= 0 && yy < rows.length) rows[yy] += 1;
    }
    let score = 0;
    for (let i = 1; i < rows.length; i += 1) score += (rows[i] - rows[i - 1]) ** 2;
    if (score > bestScore) {
      bestScore = score;
      best = angle;
    }
  }
  return best;
};

/**
 * The photo as Tesseract should see it: the paper alone (the rest painted
 * white), greyscale with full contrast, scaled to OCR_TARGET_WIDTH and
 * turned upright.
 */
const prepareForOcr = (image: ImageBitmap): HTMLCanvasElement => {
  const paper = findPaper(image);
  const rect = paper?.rect ?? { x: 0, y: 0, w: image.width, h: image.height };
  const scale = Math.min(OCR_TARGET_WIDTH / rect.w, OCR_MAX_HEIGHT / rect.h);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(rect.w * scale));
  canvas.height = Math.max(1, Math.round(rect.h * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('No canvas');
  ctx.drawImage(image, rect.x, rect.y, rect.w, rect.h, 0, 0, canvas.width, canvas.height);
  toGreyscale(canvas, ctx);

  if (paper) {
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = pixels.data;
    // canvas pixel -> probe pixel
    const toProbe = paper.probeWidth / image.width / scale;
    const offX = (rect.x * paper.probeWidth) / image.width;
    const offY = (rect.y * paper.probeWidth) / image.width;
    for (let y = 0; y < canvas.height; y += 1) {
      const py = Math.min(paper.probeHeight - 1, Math.floor(offY + y * toProbe));
      for (let x = 0; x < canvas.width; x += 1) {
        const px = Math.min(paper.probeWidth - 1, Math.floor(offX + x * toProbe));
        if (!paper.mask[py * paper.probeWidth + px]) {
          const i = (y * canvas.width + x) * 4;
          d[i] = d[i + 1] = d[i + 2] = 255;
        }
      }
    }
    ctx.putImageData(pixels, 0, 0);
  }

  const angle = findSkew(canvas);
  if (angle === 0) return canvas;
  // turn it back by the tilt, on white, keeping the corners
  const radians = (-angle * Math.PI) / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  const upright = document.createElement('canvas');
  upright.width = Math.round(canvas.width * cos + canvas.height * sin);
  upright.height = Math.round(canvas.width * sin + canvas.height * cos);
  const uctx = upright.getContext('2d');
  if (!uctx) return canvas;
  uctx.fillStyle = '#fff';
  uctx.fillRect(0, 0, upright.width, upright.height);
  uctx.translate(upright.width / 2, upright.height / 2);
  uctx.rotate(radians);
  uctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  return upright;
};

// Macedonian fiscal receipts print a Data Matrix (some printers a QR):
// zxing-wasm reads both and hands back the raw bytes the server parses
const findFiscalCode = async (image: ImageBitmap): Promise<string | null> => {
  const { prepareZXingModule, readBarcodes } = await import('zxing-wasm/reader');
  prepareZXingModule({
    overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? ZXING_WASM_URL : prefix + path) },
  });
  for (const attempt of CODE_TRIES) {
    const { canvas, ctx } = drawScaled(image, attempt.maxSide, attempt.bottomHalf);
    const codes = await readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), {
      formats: ['DataMatrix', 'QRCode'],
      tryHarder: true,
      maxNumberOfSymbols: 4,
    });
    const fiscal = codes.find((code) => code.isValid && isFiscalReceiptQr(code.text));
    if (fiscal) return bytesToBase64(fiscal.bytes);
  }
  return null;
};

/**
 * Reads a receipt photo in the browser: the fiscal code (Data Matrix or QR)
 * with zxing-wasm, the printed
 * rows with tesseract.js (Macedonian + English models, fetched once and
 * cached by the browser). The photo never leaves the device; only the QR
 * bytes and the text rows are sent, as the phone app does. Both libraries
 * load on first use, so no other page carries them.
 */
export class ReceiptOcrServices {
  /** The photo's fiscal code as base64 bytes, or null when none reads. */
  static async readCode(file: Blob, onProgress: TReceiptOcrProgress): Promise<string | null> {
    const image = await loadImage(file);
    try {
      onProgress(ReceiptOcrStageEnum.Qr, 0);
      return await findFiscalCode(image);
    } finally {
      image.close();
    }
  }

  /** The photo's printed rows, top to bottom. */
  static async readText(file: Blob, onProgress: TReceiptOcrProgress): Promise<string[]> {
    const image = await loadImage(file);
    try {
      onProgress(ReceiptOcrStageEnum.Loading, 0);
      const { createWorker, PSM } = await import('tesseract.js');
      const worker = await createWorker(['mkd', 'eng'], 1, {
        logger: (m: { status: string; progress: number }) => {
          if (m.status === 'recognizing text') onProgress(ReceiptOcrStageEnum.Reading, m.progress);
          else onProgress(ReceiptOcrStageEnum.Loading, m.progress);
        },
      });
      try {
        const prepared = prepareForOcr(image);
        const { data } = await worker.recognize(prepared, {}, { blocks: true });
        const lines = (data.blocks ?? []).flatMap((block) => block.paragraphs.flatMap((paragraph) => paragraph.lines));
        const pieces: IOcrPiece[] = lines.map((line) => ({ text: line.text, bbox: line.bbox }));
        const rows = groupOcrPiecesIntoRows(pieces);
        // the date row again, digits only; last, so the server prefers it
        const timeWord = findTimeWord(lines.flatMap((line) => line.words));
        if (timeWord) {
          await worker.setParameters({ tessedit_char_whitelist: DATE_ROW_WHITELIST, tessedit_pageseg_mode: PSM.SINGLE_LINE });
          const readings: string[] = [];
          for (const band of DATE_ROW_BANDS) {
            const { top, height } = dateRowBand(timeWord, band, prepared.height);
            const strip = document.createElement('canvas');
            strip.width = prepared.width * DATE_ROW_SCALE;
            strip.height = Math.max(1, height * DATE_ROW_SCALE);
            const sctx = strip.getContext('2d');
            if (!sctx) break;
            sctx.imageSmoothingQuality = 'high';
            sctx.drawImage(prepared, 0, top, prepared.width, height, 0, 0, strip.width, strip.height);
            readings.push((await worker.recognize(strip)).data.text);
          }
          const dateLine = voteDateReadings(readings);
          if (dateLine) rows.push(dateLine);
        }
        return rows;
      } finally {
        await worker.terminate();
      }
    } finally {
      image.close();
    }
  }

  /**
   * The photo as a JPEG (base64, no data: prefix) for the server's photo
   * read: upright, at most PHOTO_MAX_SIDE px on its long side (~0.5-1 MB).
   */
  static async toJpegBase64(file: Blob): Promise<string> {
    const image = await loadImage(file);
    try {
      const { canvas } = drawScaled(image, PHOTO_MAX_SIDE);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', PHOTO_JPEG_QUALITY));
      if (!blob) throw new Error('The photo could not be encoded');
      return bytesToBase64(new Uint8Array(await blob.arrayBuffer()));
    } finally {
      image.close();
    }
  }

  /** Code and text from one photo; the text is skipped when no code reads. */
  static async read(file: Blob, onProgress: TReceiptOcrProgress): Promise<IReceiptOcrResult> {
    const qrPayloadBase64 = await ReceiptOcrServices.readCode(file, onProgress);
    if (!qrPayloadBase64) return { qrPayloadBase64: null, lines: [] };
    return { qrPayloadBase64, lines: await ReceiptOcrServices.readText(file, onProgress) };
  }
}
