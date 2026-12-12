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

// Gives `next dev` access to local Cloudflare bindings. No-ops outside the dev server,
// so `next build` on Vercel is unchanged. https://opennext.js.org/cloudflare/get-started
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
initOpenNextCloudflareForDev();
