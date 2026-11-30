import type { NextConfig } from "next";

// Static export for GitHub Pages: https://moogii5596.github.io/Pinball/
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "/Pinball";

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  trailingSlash: true,
  images: { unoptimized: true },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
