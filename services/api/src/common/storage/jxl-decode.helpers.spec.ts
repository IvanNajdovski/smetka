import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { saveResizedImage } from './image-storage.helpers.js';
import { decodeJxlToRgba, detectImageMimeType, isJxl } from './jxl-decode.helpers.js';

// 600x400 half-transparent blue, encoded with @jsquash/jxl; 372 bytes, so
// readFile hands it back inside Node's shared buffer pool (the decoder
// must get only this file's bytes, not the whole pool)
const FIXTURE = join(import.meta.dirname, '__fixtures__', 'blue-600x400.jxl');

describe('JPEG XL uploads', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'smetka-jxl-'));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('recognises JXL by its bytes, whatever type the browser sent', async () => {
    const jxl = await readFile(FIXTURE);
    const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#fff' } }).png().toBuffer();
    const container = Buffer.from([0, 0, 0, 0x0c, 0x4a, 0x58, 0x4c, 0x20, 0x0d, 0x0a, 0x87, 0x0a, 0, 0]);
    expect(isJxl(jxl)).toBe(true);
    expect(isJxl(container)).toBe(true);
    expect(isJxl(png)).toBe(false);
    expect(detectImageMimeType(jxl, 'application/octet-stream')).toBe('image/jxl');
    expect(detectImageMimeType(jxl, '')).toBe('image/jxl');
    expect(detectImageMimeType(png, 'image/png')).toBe('image/png');
    // a PNG named logo.svg (Syoss, 2026-11-16) is stored as a raster, not sanitized as XML
    expect(detectImageMimeType(png, 'image/svg+xml')).toBe('image/png');
    expect(detectImageMimeType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'image/svg+xml')).toBe('image/svg+xml');
  });

  it('recognises an SVG sent with no type or a generic one (kras.hr Ki-Ki and Bajadera logos, 2026-12-15)', () => {
    const svg = Buffer.from('<svg width="430" height="203" viewBox="0 0 430 203" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>');
    const declared = Buffer.from('\uFEFF<?xml version="1.0" encoding="UTF-8"?>\n<!-- Generator: Illustrator -->\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x">\n<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    expect(detectImageMimeType(svg, '')).toBe('image/svg+xml');
    expect(detectImageMimeType(svg, 'application/octet-stream')).toBe('image/svg+xml');
    expect(detectImageMimeType(declared, 'text/xml')).toBe('image/svg+xml');
    expect(detectImageMimeType(Buffer.from('<html><svg></svg></html>'), '')).toBe('');
  });

  it('decodes to RGBA pixels', async () => {
    const image = await decodeJxlToRgba(await readFile(FIXTURE));
    expect([image.width, image.height, image.data.length]).toEqual([600, 400, 600 * 400 * 4]);
    // blue, alpha about half
    expect(image.data[2]).toBeGreaterThan(240);
    expect(image.data[3]).toBeGreaterThan(100);
    expect(image.data[3]).toBeLessThan(160);
  });

  it('stores a JXL upload as webp with its thumbnail, keeping transparency', async () => {
    const stored = await saveResizedImage(await readFile(FIXTURE), dir, 'b1-logo', 512, 128);
    expect(stored.filename).toMatch(/^b1-logo-[0-9a-f]{10}\.webp$/);
    const full = await sharp(join(dir, stored.files[0])).metadata();
    const thumb = await sharp(join(dir, stored.files[1])).metadata();
    expect([full.format, full.width, full.height, full.hasAlpha]).toEqual(['webp', 512, 341, true]);
    expect([thumb.width, thumb.height]).toEqual([128, 85]);
  });

  it('rejects a corrupt JXL file', async () => {
    const broken = Buffer.concat([Buffer.from([0xff, 0x0a]), Buffer.alloc(64, 0x55)]);
    await expect(decodeJxlToRgba(broken)).rejects.toThrow();
  });
});
