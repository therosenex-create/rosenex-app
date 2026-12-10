import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pages here are per-user (auth cookies), so Cache Components stays off for simplicity.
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
