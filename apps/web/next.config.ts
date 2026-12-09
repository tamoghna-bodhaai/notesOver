import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  transpilePackages: ["@notesover/ui", "@notesover/curriculum"],
  // NEXT_DIST_DIR lets a second dev server (e.g. AUTH_MODE=session for testing sign-in) run beside the usual one.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
};
export default nextConfig;
