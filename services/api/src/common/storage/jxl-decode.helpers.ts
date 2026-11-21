import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

import decodeJxl, { init as initJxl } from '@jsquash/jxl/decode.js';

// JPEG XL uploads. sharp's prebuilt libvips ships without libjxl
// (`sharp.format.jxl.input` is all false), so a .jxl file is decoded here
// with @jsquash/jxl (libjxl compiled to WebAssembly, nothing to install on
// the server) and handed to sharp as raw RGBA pixels; from there it goes
// through the same webp pipeline as every other raster upload.

// A bare codestream starts FF 0A; the ISO BMFF container starts with a
// 12-byte "JXL " signature box.
const JXL_CODESTREAM = Buffer.from([0xff, 0x0a]);
const JXL_CONTAINER = Buffer.from([0x00, 0x00, 0x00, 0x0c, 0x4a, 0x58, 0x4c, 0x20, 0x0d, 0x0a, 0x87, 0x0a]);

export const JXL_MIME_TYPE = 'image/jxl';

export const isJxl = (buffer: Buffer): boolean =>
  buffer.subarray(0, JXL_CODESTREAM.length).equals(JXL_CODESTREAM) ||
  buffer.subarray(0, JXL_CONTAINER.length).equals(JXL_CONTAINER);

// Raster signatures, for files whose declared type is wrong.
const RASTER_SIGNATURES: [string, (b: Buffer) => boolean][] = [
  ['image/png', (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  ['image/jpeg', (b) => b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))],
  ['image/gif', (b) => b.subarray(0, 4).toString('latin1') === 'GIF8'],
  ['image/webp', (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP'],
];

/** The file's own bytes decide when they're a known raster format:
 *  browsers that don't know JPEG XL send a .jxl file with an empty or
 *  generic type, and a PNG saved as `logo.svg` (Syoss, 2026-11-16: a
 *  brand site's "SVG" logo was a PNG) arrives as `image/svg+xml`, and the
 *  SVG sanitizer would garble it. Anything else keeps the type it was
 *  sent with. */
export const detectImageMimeType = (buffer: Buffer, declared: string): string => {
  if (isJxl(buffer)) return JXL_MIME_TYPE;
  return RASTER_SIGNATURES.find(([, matches]) => matches(buffer))?.[0] ?? declared;
};

// emscripten would fetch() the .wasm by URL, which Node can't do for a
// file path, so the module is compiled once from disk and passed in.
let ready: Promise<unknown> | undefined;
const ensureDecoder = () => {
  ready ??= (async () => {
    const wasmPath = createRequire(import.meta.url).resolve('@jsquash/jxl/codec/dec/jxl_dec.wasm');
    await initJxl(await WebAssembly.compile(await readFile(wasmPath)));
  })();
  return ready;
};

export interface IRawImage {
  data: Buffer;
  width: number;
  height: number;
}

/** Decodes a JPEG XL file to 8-bit RGBA. Throws on a corrupt file. */
export async function decodeJxlToRgba(buffer: Buffer): Promise<IRawImage> {
  await ensureDecoder();
  const bytes = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
  const image = await decodeJxl(bytes);
  return {
    data: Buffer.from(image.data.buffer, image.data.byteOffset, image.data.byteLength),
    width: image.width,
    height: image.height,
  };
}
