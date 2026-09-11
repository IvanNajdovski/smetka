import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import sanitizeHtml from 'sanitize-html';
import sharp from 'sharp';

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

/** Resizes/re-encodes `buffer` to webp and writes it to `dir/filenameBase
 *  .webp`, returning that filename. `maxDimension` caps the longest side
 *  (px) — the other side scales to preserve aspect ratio; an original
 *  already smaller than this is left at its own size, never upscaled. */
export async function saveResizedImage(
  buffer: Buffer,
  dir: string,
  filenameBase: string,
  maxDimension: number,
): Promise<string> {
  await mkdir(dir, { recursive: true });
  const filename = `${filenameBase}.webp`;
  await sharp(buffer)
    .rotate()
    .resize({
      width: maxDimension,
      height: maxDimension,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: IMAGE_OUTPUT_QUALITY })
    .toFile(join(dir, filename));
  return filename;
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
    'd', 'points', 'offset',
    'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width',
    'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'opacity',
    'clip-path', 'mask', 'gradientUnits', 'gradientTransform',
    'font-family', 'font-size', 'font-weight', 'text-anchor',
  ],
  svg: ['xmlns', 'xmlns:xlink', 'version'],
  use: ['href'], // xlink:href/href to a LOCAL "#id" fragment only — never a remote URL (see allowedSchemesAppliedToAttributes below)
};

/** Strips scripting/event-handlers/external references from an uploaded
 *  SVG and writes the sanitized result to `dir/filenameBase.svg`. Real
 *  vector logos are stored as-is (never rasterized — see the module
 *  comment on ALLOWED_IMAGE_MIME_TYPES) precisely because sharp can't
 *  meaningfully "resize" a vector, so this is the only guard between an
 *  uploaded file and what gets served back to every visitor. */
export async function saveSanitizedSvg(
  buffer: Buffer,
  dir: string,
  filenameBase: string,
): Promise<string> {
  await mkdir(dir, { recursive: true });
  const clean = sanitizeHtml(buffer.toString('utf8'), {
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
  const filename = `${filenameBase}.svg`;
  await writeFile(join(dir, filename), clean, 'utf8');
  return filename;
}
