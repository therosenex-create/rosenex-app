import type { NextConfig } from "next";

const SITE = "https://rosenex.co";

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
  // Web preview of the Rosenex Crew iPhone app (built from mobile/ with
  // `npm run build:web`). Every app route falls back to its single page.
  async rewrites() {
    return [
      { source: "/mobile", destination: "/mobile/index.html" },
      { source: "/mobile/:path*", destination: "/mobile/index.html" },
    ];
  },
  async redirects() {
    return [
      // The public website lives at rosenex.co; the app no longer duplicates it.
      { source: "/about", destination: `${SITE}/about/`, permanent: true },
      { source: "/services", destination: `${SITE}/services/`, permanent: true },
      { source: "/projects", destination: `${SITE}/projects/`, permanent: true },
      { source: "/contact", destination: "/request", permanent: true },
      // Old admin paths moved to the office area.
      { source: "/admin", destination: "/dashboard", permanent: false },
      { source: "/admin/team", destination: "/office/people", permanent: false },
      { source: "/admin/board", destination: "/board", permanent: false },
      { source: "/admin/requests/:id", destination: "/office/requests/:id", permanent: false },
      { source: "/admin/:path*", destination: "/office/:path*", permanent: false },
      { source: "/office", destination: "/dashboard", permanent: false },
      { source: "/office/jobs", destination: "/office/projects", permanent: false },
      { source: "/admin/jobs", destination: "/office/projects", permanent: false },
    ];
  },
};

export default nextConfig;

// Gives `next dev` access to local Cloudflare bindings. No-ops outside the dev server,
// so `next build` on Vercel is unchanged. https://opennext.js.org/cloudflare/get-started
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
initOpenNextCloudflareForDev();
