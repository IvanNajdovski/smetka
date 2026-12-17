// A chain flyer's PDF from R2 (`flyers/<chain>/<hash>.pdf`, written by
// services/ingest's fetch_flyers.py), served from the site's own origin so
// the flyer viewer's pdf.js can read it without a CORS rule on the bucket.
// Byte ranges pass through (206), so pdf.js fetches the parts a page needs
// and the first page of a 28 MB catalog shows before the rest arrives. The
// name is the file's content hash, so it never changes: cached for a year
// (Cloudflare caches .pdf paths at the edge and answers ranges from that).
// Only that one folder and name shape pass, so this is no open proxy.
const CHAIN_RE = /^[a-z0-9-]{1,40}$/;
const FILE_RE = /^[0-9a-f]{16}\.pdf$/;
const RANGE_RE = /^bytes=\d*-\d*$/;
const PASSED_HEADERS = ['content-length', 'content-range', 'etag', 'last-modified'];

interface IFlyerFileContext {
  params: Promise<{ chain: string; file: string }>;
}

export const GET = async (request: Request, { params }: IFlyerFileContext) => {
  const { chain, file } = await params;
  const base = process.env.NEXT_PUBLIC_IMAGES_URL;
  if (!base || !CHAIN_RE.test(chain) || !FILE_RE.test(file)) return new Response(null, { status: 404 });
  const range = request.headers.get('range');
  const upstream = await fetch(`${base}/flyers/${chain}/${file}`, {
    cache: 'no-store',
    headers: range && RANGE_RE.test(range) ? { range } : undefined,
  });
  if (upstream.status === 416) return new Response(null, { status: 416 });
  if (!upstream.ok || !upstream.body) return new Response(null, { status: upstream.status === 404 ? 404 : 502 });
  const headers = new Headers({
    'content-type': 'application/pdf',
    'cache-control': 'public, max-age=31536000, immutable',
    'content-disposition': `inline; filename="${chain}-${file}"`,
    'accept-ranges': 'bytes',
  });
  for (const name of PASSED_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
};
