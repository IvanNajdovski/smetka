import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin();

const nextConfig: NextConfig = {
  // @smetka/ui ships TypeScript source (shared with apps/admin)
  transpilePackages: ["@smetka/ui"],
};

export default withNextIntl(nextConfig);
