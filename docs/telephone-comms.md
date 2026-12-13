# Telephone & Communications dashboard

Admin-only page at `/office/communications` (nav: "Phone & messages"). Shows what the Rosenex phone system logs: incoming calls, missed calls, voicemails with transcripts, texts, caller history, pending callbacks, assigned personnel and completed follow-ups.

## Which app
The order said "existing Rosenex Angular app". No Angular app exists on the box or in the repo (no `@angular` package, no `angular.json`; checked /workspace, rosenex-os, standing-rules.md and the register). The only Rosenex operations app is this Next.js + Supabase app (app.rosenex.co), so the dashboard lives here as an admin page.

## Pieces
| File | What |
|---|---|
| `src/app/(app)/office/communications/page.tsx` | Server page. `requireRole(["admin"])`, then loads the snapshot. |
| `src/app/(app)/office/communications/CommsView.tsx` | Rendering: summary, 8 sections, empty/setup/error states. |
| `src/lib/comms.ts` | Loader + defensive parser for `dashboard-data.json` (schema_version 1). |
| `supabase/migrations/0009_telephone_comms.sql` | **Not applied.** One-row table `comms_snapshot`, admin-read RLS, `comms_import()` function, optional `comms_writers` allow-list. |
| `scripts/comms-sync.mjs` | Box-side loader: reads the JSON (read-only) and calls `comms_import()` with the public key + a sync user's login from env. |

## Data flow (proposed, nothing here is live)
```
comms.py export-json  ->  dashboard-data.json (box, read-only to everyone but comms.py)
        |  node scripts/comms-sync.mjs <file>        (after every export, e.g. same step that runs export-json)
        v
supabase rpc comms_import(p jsonb)   -- security definer; admin or comms_writers only; schema_version 1 only; never lets an older export replace a newer one
        v
public.comms_snapshot (one row, RLS: admins read, nobody writes directly)
        v
/office/communications  (admin session required)
```
History and the audit ledger stay on the box (CSV files + daily Drive backups). The app shows the latest export only.

## What the owner must do to go live
1. Review and merge this PR (it does not touch PR 1 to 4).
2. Run `0009_telephone_comms.sql` in the Supabase SQL editor (adds one table, one function, one allow-list table; changes nothing existing).
3. Choose the sync identity: (a) recommended, create a dedicated Supabase user (customer role) for the box, add its id to `comms_writers`, store its login in the box vault; or (b) sign in as an admin and run the script by hand.
4. Run the first sync, open /office/communications, confirm COM-20261212-001 is listed.

Only the public (publishable) key is used. The sync login is read from environment variables and is never stored in the repo.

## How it was tested (no production access)
Against a local stand-in for the Supabase endpoints (`mock-supabase.mjs`) serving the real `dashboard-data.json`, driven by headless Chrome (`e2e.mjs`, 36 checks): anonymous and employee blocked; setup-pending, nothing-synced and database-error states; the real missed call in every section; voicemail transcript and script-tag escaping, callbacks, assignment, completed follow-up and caller history using a fixture built with the real `comms.py` in a throw-away folder; zero-row export; stale export warning; phone width. The migration was run on a real Postgres engine (PGlite) with stand-ins for Supabase auth (`migration-test.mjs`, 17 checks incl. RLS and direct-write denial). `comms-sync.mjs` was run against the stand-in (dry run, bad file, no credentials, wrong password, success with identical payload). `tsc`, `eslint` and `next build` are clean.

Not tested: a real Supabase project (migration not applied), the Cloudflare Worker build of this page (it uses the same primitives as the other admin pages; PR 4 is not in this branch's base).
