import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

import { DeleteObjectsCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Logger } from '@nestjs/common';

// Admin uploads are saved locally and copied to Cloudflare R2 under the same
// name. When every file of an upload reached R2 and
// CLOUDFLARE_R2_PUBLIC_BASE_URL is set, the database gets the public R2 URL
// right away (uploadedImageUrl), so the site shows it at once. Otherwise it
// keeps the local `/uploads/...` path, which services/ingest's
// upload_images_to_r2.py --apply --rewrite-urls sends and switches later.
// Without the CLOUDFLARE_R2_* settings the copy is skipped. A failed copy
// never fails the upload.

const R2_ENV_KEYS = [
  'CLOUDFLARE_R2_ACCOUNT_ID',
  'CLOUDFLARE_R2_ACCESS_KEY_ID',
  'CLOUDFLARE_R2_SECRET_ACCESS_KEY',
  'CLOUDFLARE_R2_BUCKET_NAME',
] as const;

/** File names carry a content fingerprint (image-storage.helpers.ts), so an
 *  object never changes under its name and can be cached for good. */
export const R2_CACHE_CONTROL = 'public, max-age=31536000, immutable';

const CONTENT_TYPES: Record<string, string> = {
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

const logger = new Logger('R2Mirror');

interface IR2Target {
  client: S3Client;
  bucket: string;
}

let target: IR2Target | null | undefined;

function getTarget(): IR2Target | null {
  if (target !== undefined) return target;
  const missing = R2_ENV_KEYS.filter((key) => !process.env[key]);
  if (missing.length) {
    logger.log(`R2 copy off (missing ${missing.join(', ')}); uploads stay local only`);
    target = null;
    return target;
  }
  target = {
    bucket: process.env.CLOUDFLARE_R2_BUCKET_NAME as string,
    client: new S3Client({
      region: 'auto',
      endpoint: `https://${process.env.CLOUDFLARE_R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.CLOUDFLARE_R2_ACCESS_KEY_ID as string,
        secretAccessKey: process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY as string,
      },
    }),
  };
  return target;
}

/** Copies `dir/<name>` to R2 as `<folder>/<name>` for each name; true
 *  when every copy landed. */
export async function mirrorToR2(folder: string, dir: string, filenames: string[]): Promise<boolean> {
  const r2 = getTarget();
  if (!r2) return false;
  let allCopied = true;
  for (const name of filenames) {
    const key = `${folder}/${name}`;
    try {
      await r2.client.send(
        new PutObjectCommand({
          Bucket: r2.bucket,
          Key: key,
          Body: await readFile(join(dir, name)),
          ContentType: CONTENT_TYPES[extname(name).toLowerCase()] ?? 'application/octet-stream',
          CacheControl: R2_CACHE_CONTROL,
        }),
      );
    } catch (error) {
      logger.warn(`R2 copy of ${key} failed: ${(error as Error).message}`);
      allCopied = false;
    }
  }
  return allCopied;
}

/** The URL to save for an uploaded `<folder>/<filename>`: the public R2 URL
 *  once `mirrorToR2` copied it, else the local `/uploads/<folder>/...` path. */
export function uploadedImageUrl(folder: string, filename: string, onR2: boolean): string {
  const base = (process.env.CLOUDFLARE_R2_PUBLIC_BASE_URL ?? '').replace(/\/$/, '');
  return onR2 && base ? `${base}/${folder}/${filename}` : `/uploads/${folder}/${filename}`;
}

/** Removes `<folder>/<name>` from R2 for each name (old versions). */
export async function deleteFromR2(folder: string, filenames: string[]): Promise<void> {
  const r2 = getTarget();
  if (!r2 || !filenames.length) return;
  try {
    await r2.client.send(
      new DeleteObjectsCommand({
        Bucket: r2.bucket,
        Delete: { Objects: filenames.map((name) => ({ Key: `${folder}/${name}` })), Quiet: true },
      }),
    );
  } catch (error) {
    logger.warn(`R2 delete in ${folder}/ failed: ${(error as Error).message}`);
  }
}
