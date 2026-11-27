import path from "node:path";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin();

// deploy/docker/web.Dockerfile builds with NEXT_STANDALONE=1: a standalone
// server (traced from the repo root, for the workspace packages) whose /api
// is rewritten to the api container, so the browser calls the site's own
// origin. Local `next dev` / `next start` are unchanged.
const standalone = process.env.NEXT_STANDALONE === "1";
const apiInternalUrl = process.env.API_INTERNAL_URL;

const nextConfig: NextConfig = {
  // @smetka/ui ships TypeScript source (shared with apps/admin)
  transpilePackages: ["@smetka/ui"],
  ...(standalone
    ? {
        output: "standalone" as const,
        outputFileTracingRoot: path.join(__dirname, "../.."),
      }
    : {}),
  ...(apiInternalUrl
    ? {
        async rewrites() {
          return [{ source: "/api/:path*", destination: `${apiInternalUrl}/:path*` }];
        },
      }
    : {}),
};

export default withNextIntl(nextConfig);
