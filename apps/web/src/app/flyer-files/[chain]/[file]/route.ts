// A chain flyer's PDF from R2 (`flyers/<chain>/<hash>.pdf`, written by
// services/ingest's fetch_flyers.py), served from the site's own origin so
// the flyer viewer's pdf.js can read it without a CORS rule on the bucket.
// The name is the file's content hash, so it never changes: cached for a
// year (Cloudflare caches .pdf paths at the edge). Only that one folder and
// name shape pass, so this is no open proxy.
const CHAIN_RE = /^[a-z0-9-]{1,40}$/;
const FILE_RE = /^[0-9a-f]{16}\.pdf$/;

interface IFlyerFileContext {
  params: Promise<{ chain: string; file: string }>;
}

export const GET = async (_request: Request, { params }: IFlyerFileContext) => {
  const { chain, file } = await params;
  const base = process.env.NEXT_PUBLIC_IMAGES_URL;
  if (!base || !CHAIN_RE.test(chain) || !FILE_RE.test(file)) return new Response(null, { status: 404 });
  const upstream = await fetch(`${base}/flyers/${chain}/${file}`, { cache: 'no-store' });
  if (!upstream.ok || !upstream.body) return new Response(null, { status: upstream.status === 404 ? 404 : 502 });
  const headers = new Headers({
    'content-type': 'application/pdf',
    'cache-control': 'public, max-age=31536000, immutable',
    'content-disposition': `inline; filename="${chain}-${file}"`,
  });
  const length = upstream.headers.get('content-length');
  if (length) headers.set('content-length', length);
  return new Response(upstream.body, { status: 200, headers });
};
