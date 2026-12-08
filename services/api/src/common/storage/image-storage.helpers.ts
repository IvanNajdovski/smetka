import { createHash } from 'node:crypto';
import { mkdir, readdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import sanitizeHtml from 'sanitize-html';
import sharp, { type Sharp } from 'sharp';

import { decodeJxlToRgba, isJxl, JXL_MIME_TYPE } from './jxl-decode.helpers.js';

// ported from the sibling preprop project's local-image-storage.ts (same
// sharp pipeline: auto-orient from EXIF then strip it, cap the longest
// side without ever enlarging a smaller original, re-encode to webp at a
// fixed quality) — no reason to invent a different one for this repo's
// first image-upload feature.
export const ALLOWED_RASTER_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  // decoded by jxl-decode.helpers.ts, then the same webp pipeline
  JXL_MIME_TYPE,
]);

// SVG is common for real brand logos (many brand kits ship a logo.svg,
// nothing else) but deliberately isn't run through the sharp pipeline
// above: sharp/libvips rasterizes SVG at a fixed density rather than
// resizing a vector "inside a bounding box" the way it does for a raster
// image, so piping it through saveResizedImage() would throw away the
// exact property (infinite scaling with no quality loss) that makes SVG
// worth uploading. It's stored as-is (post-sanitize) instead — see
// saveSanitizedSvg() below.
export const ALLOWED_IMAGE_MIME_TYPES = new Set([...ALLOWED_RASTER_MIME_TYPES, 'image/svg+xml']);

export const MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024;

const IMAGE_OUTPUT_QUALITY = 80;

/** Suffix of the small copy saved beside every raster upload:
 *  `<name>.webp` has its thumbnail at `<name>-thumb.webp`. No column holds
 *  it; clients derive it from the full image's URL (apps/web's
 *  `resolveThumbUrl()`), and services/ingest's upload_images_to_r2.py
 *  uses the same suffix for product photos. */
export const THUMB_SUFFIX = '-thumb';

/** What an upload wrote: `filename` is the one the database points at,
 *  `files` every file written (it plus its thumbnail, if any). */
export interface IStoredImage {
  filename: string;
  files: string[];
}

/** Every stored name carries a fingerprint of the file's content
 *  (`<id>-logo-<hash>.webp`), so a replaced image gets a new name and URL
 *  and no cache (browser, CDN, R2's immutable copies) can show the old
 *  one. Older uploads have no fingerprint (`<id>-logo.webp`); they are
 *  never rewritten in place, so they are just as safe to cache. */
const FINGERPRINT_LENGTH = 10;

function fingerprint(body: Buffer | string): string {
  return createHash('sha256').update(body).digest('hex').slice(0, FINGERPRINT_LENGTH);
}

async function encodeWebp(source: () => Sharp, maxDimension: number): Promise<Buffer> {
  return source()
    .rotate()
    .resize({
      width: maxDimension,
      height: maxDimension,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: IMAGE_OUTPUT_QUALITY })
    .toBuffer();
}

/** Resizes/re-encodes `buffer` to webp and writes it to `dir/filenameBase-
 *  <hash>.webp`. `maxDimension` caps the longest side (px) — the other
 *  side scales to preserve aspect ratio; an original already smaller than
 *  this is left at its own size, never upscaled. With `thumbDimension` it
 *  also writes `filenameBase-<hash>-thumb.webp`, capped at that size, for
 *  lists. */
export async function saveResizedImage(
  buffer: Buffer,
  dir: string,
  filenameBase: string,
  maxDimension: number,
  thumbDimension?: number,
): Promise<IStoredImage> {
  await mkdir(dir, { recursive: true });
  // sharp can't read JPEG XL: decode it once to raw RGBA and feed that in
  const raw = isJxl(buffer) ? await decodeJxlToRgba(buffer) : null;
  const source = () =>
    raw ? sharp(raw.data, { raw: { width: raw.width, height: raw.height, channels: 4 } }) : sharp(buffer);
  const full = await encodeWebp(source, maxDimension);
  const name = `${filenameBase}-${fingerprint(full)}`;
  const filename = `${name}.webp`;
  await writeFile(join(dir, filename), full);
  const files = [filename];
  if (thumbDimension) {
    const thumbName = `${name}${THUMB_SUFFIX}.webp`;
    await writeFile(join(dir, thumbName), await encodeWebp(source, thumbDimension));
    files.push(thumbName);
  }
  return { filename, files };
}

/** Deletes the other versions of `filenameBase` in `dir` (`filenameBase.
 *  <ext>`, `filenameBase-<anything>`) except `keep`, once the database
 *  points at the new one; returns the names removed. `<id>-logo` and
 *  `<id>-image` never match each other. */
export async function removeOtherVersions(dir: string, filenameBase: string, keep: string[]): Promise<string[]> {
  const names = await readdir(dir).catch(() => [] as string[]);
  const old = names.filter(
    (name) =>
      !keep.includes(name) &&
      (name.startsWith(`${filenameBase}-`) || name.startsWith(`${filenameBase}.`)),
  );
  for (const name of old) {
    await unlink(join(dir, name)).catch(() => undefined);
  }
  return old;
}

// An uploaded SVG is untrusted input served straight back out over
// @fastify/static — <script>, event-handler attributes (onload, etc.),
// and external references (a remote <image>/xlink:href, a CSS
// url(...import)) all execute/load in the viewer's browser if a raw
// upload is trusted as-is. sanitize-html's default allowlist is HTML-
// oriented and drops SVG's own tags/attributes wholesale, so this passes
// an explicit SVG allowlist instead — geometry/structure/style tags and
// their presentation attributes, no scripting or foreign-object/external-
// reference tags at all.
const SVG_ALLOWED_TAGS = [
  'svg', 'g', 'defs', 'title', 'desc', 'symbol', 'use',
  'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
  'text', 'tspan', 'style',
  'linearGradient', 'radialGradient', 'stop', 'clipPath', 'mask', 'pattern',
];
const SVG_ALLOWED_ATTRS = {
  '*': [
    'id', 'class', 'style', 'transform',
    'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry',
    'width', 'height', 'viewBox', 'preserveAspectRatio',
    'd', 'points', 'offset', 'stop-color', 'stop-opacity',
    'fx', 'fy', 'fr', 'spreadMethod', 'gradientUnits', 'patternUnits', 'patternTransform',
    'clipPathUnits', 'maskUnits', 'maskContentUnits', 'clip-rule',
    'stroke-opacity', 'stroke-miterlimit', 'font-style', 'letter-spacing',
    'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width',
    'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'opacity',
    'clip-path', 'mask', 'gradientTransform',
    'font-family', 'font-size', 'font-weight', 'text-anchor',
  ],
  svg: ['xmlns', 'xmlns:xlink', 'version'],
  // a LOCAL "#id" reference only (localHrefsOnly drops anything else): <use>
  // draws a shape from <defs>, and a gradient or pattern borrows another's
  // stops and settings (Illustrator and web exports chain them; without the
  // reference those gradients have no colour and the shapes vanish: Lazar,
  // Edrington, 2026-12-08)
  use: ['href', 'xlink:href'],
  linearGradient: ['href', 'xlink:href'],
  radialGradient: ['href', 'xlink:href'],
  pattern: ['href', 'xlink:href'],
};

/** keeps href/xlink:href only as a same-document "#id" reference: a relative
 *  path or anything else the sanitizer lets through is removed */
export function localHrefsOnly(svg: string): string {
  return svg.replace(/\s(?:xlink:)?href\s*=\s*("[^"]*"|'[^']*')/g, (attr: string, value: string) =>
    /^["']#[^"'\s]+["']$/.test(value) ? attr : '',
  );
}

/** Strips scripting/event-handlers/external references from an uploaded
 *  SVG and writes the sanitized result to `dir/filenameBase-<hash>.svg`. Real
 *  vector logos are stored as-is (never rasterized — see the module
 *  comment on ALLOWED_IMAGE_MIME_TYPES) precisely because sharp can't
 *  meaningfully "resize" a vector, so this is the only guard between an
 *  uploaded file and what gets served back to every visitor. */
/** Everything before the <svg> tag: the XML declaration, comments and a
 *  DOCTYPE. Editors such as Vectornator write a DOCTYPE with an inline DTD
 *  ("[ <!ATTLIST ...> ]"); the sanitizer drops the tags but keeps its
 *  closing "]>" as text before <svg>, which makes the file invalid and the
 *  logo blank. None of it is needed to draw the image. */
export function withoutProlog(svg: string): string {
  const start = svg.search(/<svg[\s>/]/);
  return start > 0 ? svg.slice(start) : svg;
}

/** An <svg> copied from a web page ("Copy outerHTML") has no xmlns: a
 *  page doesn't need one, but loaded as an image file such an SVG doesn't
 *  render at all. Adds it to the root element (and xmlns:xlink when
 *  xlink:href is used). */
export function withSvgNamespaces(svg: string): string {
  return svg.replace(/<svg\b([^>]*)>/, (tag: string, attrs: string) => {
    let added = '';
    if (!/\sxmlns\s*=/.test(attrs)) added += ' xmlns="http://www.w3.org/2000/svg"';
    if (svg.includes('xlink:') && !/\sxmlns:xlink\s*=/.test(attrs)) added += ' xmlns:xlink="http://www.w3.org/1999/xlink"';
    return added ? `<svg${added}${attrs}>` : tag;
  });
}

export async function saveSanitizedSvg(
  buffer: Buffer,
  dir: string,
  filenameBase: string,
): Promise<IStoredImage> {
  await mkdir(dir, { recursive: true });
  const sanitized = sanitizeHtml(withoutProlog(buffer.toString('utf8')), {
    allowedTags: SVG_ALLOWED_TAGS,
    allowedAttributes: SVG_ALLOWED_ATTRS,
    // no protocol-relative/absolute URLs anywhere (only a same-document
    // "#fragment" reference, e.g. <use href="#icon">) — blocks both a
    // remote-image exfil/tracking vector and a javascript: URL.
    allowedSchemes: [],
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',
    // sanitize-html parses as HTML by default, which lowercases SVG's
    // camelCase attribute/tag names (viewBox -> viewbox, linearGradient
    // -> lineargradient) and silently breaks rendering — parse as XML so
    // SVG's case-sensitive names survive.
    parser: { xmlMode: true },
  });
  const clean = withSvgNamespaces(localHrefsOnly(sanitized));
  const filename = `${filenameBase}-${fingerprint(clean)}.svg`;
  await writeFile(join(dir, filename), clean, 'utf8');
  return { filename, files: [filename] };
}
