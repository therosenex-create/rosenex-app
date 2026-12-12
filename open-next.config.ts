import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// No R2 incremental cache. Pages are per-user (auth cookies) and Cache Components
// are off, so a cache bucket is not required for the Workers free plan.
export default defineCloudflareConfig();
