#!/usr/bin/env node
// Loads the phone system's dashboard-data.json into Supabase (public.comms_snapshot) through the comms_import() function.
// Read-only on the source file. Uses only the PUBLIC publishable key plus a sync user's own login.
//
//   NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=... \
//   COMMS_SYNC_EMAIL=... COMMS_SYNC_PASSWORD=... \
//   node scripts/comms-sync.mjs /workspace/rosenex-os/telephone/comms/dashboard-data.json [--dry-run]
//
// The email and password come from the environment (box vault), never from the repo or the command line.
import { readFileSync } from "node:fs";

const [file, ...flags] = process.argv.slice(2);
if (!file) { console.error("usage: comms-sync.mjs <dashboard-data.json> [--dry-run]"); process.exit(1); }
const dry = flags.includes("--dry-run");

let payload;
try { payload = JSON.parse(readFileSync(file, "utf8")); } catch (e) { console.error("cannot read export:", e.message); process.exit(1); }
const ok = payload && payload.schema_version === 1 && payload.generated_at && Array.isArray(payload.communications) && Array.isArray(payload.callbacks) && Array.isArray(payload.caller_history);
if (!ok) { console.error("not a schema_version 1 dashboard export"); process.exit(1); }
const summary = `generated_at=${payload.generated_at} communications=${payload.communications.length} callbacks=${payload.callbacks.length} callers=${payload.caller_history.length}`;
if (dry) { console.log("dry run OK:", summary); process.exit(0); }

const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key, COMMS_SYNC_EMAIL: email, COMMS_SYNC_PASSWORD: password } = process.env;
if (!url || !key || !email || !password) { console.error("missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, COMMS_SYNC_EMAIL or COMMS_SYNC_PASSWORD"); process.exit(1); }

const login = await fetch(`${url}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: key, "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
if (!login.ok) { console.error("sign-in failed:", login.status); process.exit(2); }
const { access_token } = await login.json();
const res = await fetch(`${url}/rest/v1/rpc/comms_import`, { method: "POST", headers: { apikey: key, authorization: `Bearer ${access_token}`, "content-type": "application/json" }, body: JSON.stringify({ p: payload }) });
if (!res.ok) { console.error("import failed:", res.status, (await res.text()).slice(0, 300)); process.exit(3); }
console.log("synced:", summary, "| stored generated_at:", await res.json());
