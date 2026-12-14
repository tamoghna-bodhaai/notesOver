import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  transpilePackages: ["@xplain/ui", "@xplain/curriculum"],
  // proxy.ts buffers request bodies; Next's 10 MB default would cut off larger uploads (30 MB textbook chapters, 15 MB worksheets).
  experimental: { proxyClientMaxBodySize: "32mb" },
  // NEXT_DIST_DIR lets a second dev server (e.g. AUTH_MODE=session for testing sign-in) run beside the usual one.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
};
export default nextConfig;
