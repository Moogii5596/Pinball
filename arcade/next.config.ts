import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";

// Static export: the arcade has no server code. It lives inside the Pinball repo, so the
// Turbopack root is pinned here to keep the parent project out of module resolution.
const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  turbopack: {
    root: fileURLToPath(new URL(".", import.meta.url)),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
