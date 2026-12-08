import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { localHrefsOnly, removeOtherVersions, saveResizedImage, saveSanitizedSvg, withSvgNamespaces } from './image-storage.helpers.js';

const png = (color: string) =>
  sharp({ create: { width: 600, height: 400, channels: 3, background: color } }).png().toBuffer();

describe('image storage', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'smetka-uploads-'));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('names a raster upload by its content, with the thumbnail beside it', async () => {
    const stored = await saveResizedImage(await png('#ff0000'), dir, 'b1-logo', 512, 128);
    expect(stored.filename).toMatch(/^b1-logo-[0-9a-f]{10}\.webp$/);
    expect(stored.files).toEqual([stored.filename, stored.filename.replace(/\.webp$/, '-thumb.webp')]);
    expect((await readdir(dir)).sort()).toEqual([...stored.files].sort());
  });

  it('gives the same picture the same name and a different one a new name', async () => {
    const a = await saveResizedImage(await png('#ff0000'), dir, 'b1-logo', 512);
    const again = await saveResizedImage(await png('#ff0000'), dir, 'b1-logo', 512);
    const b = await saveResizedImage(await png('#0000ff'), dir, 'b1-logo', 512);
    expect(again.filename).toBe(a.filename);
    expect(b.filename).not.toBe(a.filename);
  });

  it('fingerprints a sanitized SVG too', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect width="1" height="1"/></svg>');
    const stored = await saveSanitizedSvg(svg, dir, 'b1-logo');
    expect(stored.filename).toMatch(/^b1-logo-[0-9a-f]{10}\.svg$/);
    expect(stored.files).toEqual([stored.filename]);
  });

  it('removes older versions of that file only, legacy names included', async () => {
    for (const name of ['b1-logo.webp', 'b1-logo-thumb.webp', 'b1-logo-0123456789.svg', 'b1-image.webp', 'b10-logo.webp']) {
      await writeFile(join(dir, name), 'x');
    }
    const stored = await saveResizedImage(await png('#00ff00'), dir, 'b1-logo', 512, 128);
    const removed = await removeOtherVersions(dir, 'b1-logo', stored.files);
    expect(removed.sort()).toEqual(['b1-logo-0123456789.svg', 'b1-logo-thumb.webp', 'b1-logo.webp']);
    expect((await readdir(dir)).sort()).toEqual(['b1-image.webp', 'b10-logo.webp', ...stored.files].sort());
  });

  it('drops an XML declaration and a DOCTYPE with an inline DTD (Cosnova, 2026-12-08)', async () => {
    const exported = Buffer.from(
      '<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n' +
        '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd"\n' +
        '[\n<!ATTLIST g\n  xmlns:vectornator CDATA #FIXED "http://vectornator.io"\n  vectornator:layerName CDATA #IMPLIED >\n]>\n' +
        '<!-- Created with Vectornator -->\n' +
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 1"><path d="M0 0h2v1H0z"/></svg>',
    );
    const stored = await saveSanitizedSvg(exported, dir, 'b1-logo');
    const text = await readFile(join(dir, stored.filename), 'utf8');
    expect(text).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    expect((await sharp(join(dir, stored.filename)).metadata()).format).toBe('svg');
  });

  it('adds the xmlns a copied-from-page SVG lacks (Catrice, 2026-11-16)', async () => {
    const pasted = Buffer.from('<svg class="icon" viewBox="0 0 119 20" aria-hidden="true"><path d="M0 0h1v1z"></path></svg>');
    const stored = await saveSanitizedSvg(pasted, dir, 'b1-logo');
    const text = await readFile(join(dir, stored.filename), 'utf8');
    expect(text).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    expect((await sharp(join(dir, stored.filename)).metadata()).format).toBe('svg');
    const ok = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>';
    expect(withSvgNamespaces(ok)).toBe(ok);
    expect(withSvgNamespaces('<svg><use xlink:href="#a"/></svg>')).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><use xlink:href="#a"/></svg>',
    );
  });

  it('keeps gradient stop colours (Teo gold logo, 2026-11-26)', async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><defs><linearGradient id="g">' +
        '<stop offset="0" stop-color="#b5734c" stop-opacity=".9"></stop></linearGradient></defs>' +
        '<rect width="1" height="1" fill="url(#g)" onclick="x()"></rect></svg>',
    );
    const stored = await saveSanitizedSvg(svg, dir, 'b2-logo');
    const text = await readFile(join(dir, stored.filename), 'utf8');
    expect(text).toContain('stop-color="#b5734c"');
    expect(text).toContain('stop-opacity=".9"');
    expect(text).not.toContain('onclick');
  });

  it('keeps a gradient borrowing another by href (Lazar, Edrington, 2026-12-08)', async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 2 1"><defs>' +
        '<linearGradient id="a"><stop offset="0" stop-color="#906b3f"></stop></linearGradient>' +
        '<linearGradient id="b" xlink:href="#a" x1="0"></linearGradient>' +
        '<linearGradient id="c" href="#a"></linearGradient></defs>' +
        '<rect width="1" height="1" fill="url(#b)"></rect><rect x="1" width="1" height="1" fill="url(#c)"></rect></svg>',
    );
    const stored = await saveSanitizedSvg(svg, dir, 'lazar-logo');
    const text = await readFile(join(dir, stored.filename), 'utf8');
    expect(text).toContain('xlink:href="#a"');
    expect(text).toContain('href="#a"');
  });

  it('drops an href that is not a same-document #id', () => {
    expect(localHrefsOnly('<use href="#ok"></use><use xlink:href="other.svg#x"></use><use href="/img.png"></use>')).toBe(
      '<use href="#ok"></use><use></use><use></use>',
    );
  });
});
