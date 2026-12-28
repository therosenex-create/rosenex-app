#!/usr/bin/env node
/**
 * Rebuild public/mobile for the Supabase project in the current environment.
 * The committed bundle is not a staging artifact. Run this before a release.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const url = process.env.EXPO_PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY || process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!url || !key) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, or the EXPO_PUBLIC_ equivalents, before rebuilding /mobile.");
  process.exit(1);
}

const mobile = join(root, "mobile");
if (!existsSync(join(mobile, "node_modules"))) {
  const install = spawnSync("npm", ["ci"], { cwd: mobile, stdio: "inherit", env: process.env });
  if (install.status !== 0) process.exit(install.status ?? 1);
}

const env = {
  ...process.env,
  EXPO_PUBLIC_SUPABASE_URL: url,
  EXPO_PUBLIC_SUPABASE_KEY: key,
};
const build = spawnSync("npm", ["run", "build:web"], { cwd: mobile, stdio: "inherit", env });
process.exit(build.status ?? 1);
