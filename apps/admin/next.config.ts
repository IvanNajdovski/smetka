import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // @smetka/ui ships TypeScript source (shared with apps/admin)
  transpilePackages: ["@smetka/ui"],
};

export default nextConfig;
