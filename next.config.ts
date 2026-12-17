import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // The dev server only trusts "localhost" by default; without this, opening the app on
  // 127.0.0.1 blocks its scripts and the page stays blank.
  allowedDevOrigins: ["127.0.0.1"],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    root: process.cwd(),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
