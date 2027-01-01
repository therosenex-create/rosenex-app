# Rosenex business app

The operations platform for Rosenex at **app.rosenex.co**. The public website is separate (rosenex.co, WordPress); its quote form posts into this app.

**Stack:** Next.js 16 (App Router) · Supabase (email logins, Postgres with row-level security, file storage) · Tailwind CSS 4. Deploys to Vercel.

## Roles and areas

| Role | Home | What they do |
| --- | --- | --- |
| Administrator, Executive | `/dashboard` | Company pipeline, inquiries, Bid Desk, jobs, crew time (and corrections), people and invitations, board posts, audit log |
| Project manager | `/dashboard` | Their inquiries and follow-ups, Bid Desk, jobs, crew on the clock, portal requests |
| Finance | `/dashboard` | Labor hours by job and person, overtime, awarded value, accepted quotes, CSV export |
| Field employee | `/crew` | Time clock by job with breaks and GPS, weekly hours, company board, staff directory |
| Customer | `/portal` | Bid requests with plans, status, quote review and acceptance |

Everyone gets in-app notifications (`/notifications`). Staff join by invitation (People > Invite): the invited email gets its role automatically at sign-up. Inactive accounts are locked out.

## Website inquiries

`POST https://app.rosenex.co/api/inquiries` accepts JSON (from rosenex.co, CORS allowed) or a normal HTML form post (redirects to `_return` or `/request?sent=1`). Fields: `first_name`, `last_name`, `email`, `phone`, `organization`, `project_type`, `description`, `location`. A hidden `website` field is a spam trap. Submissions are rate-limited in the database (5 per hour per email or IP) and notify executives and project managers.

Security is enforced in the database (`supabase/migrations/`): customers only see their own requests and files, crews can't backdate punches, only administrators change roles, and every change to people, inquiries, requests, bids, jobs and punch corrections is written to the audit log.

## Setup (about 20 minutes)

1. **Supabase project.** Create a free project at [supabase.com](https://supabase.com). Open **SQL Editor > New query**, paste `supabase/migrations/0001_init.sql` and press **Run**, then do the same with `0002_phase1_platform.sql`.
2. **Auth settings.** In **Authentication > URL Configuration**, set Site URL to your domain (for example `https://app.rosenex.co`) and add `https://app.rosenex.co/auth/confirm` to Redirect URLs. Optional: under **Authentication > Emails > SMTP**, send from `info@rosenex.co` instead of Supabase's test mailer, which is rate-limited.
3. **Keys.** From **Project Settings > API Keys**, copy the project URL and the publishable key into `.env.local` (see `.env.example`).
4. **Run locally:** `npm install` then `npm run dev`, and open http://localhost:3000.
5. **Become admin.** The **first account created is made admin automatically**. Sign up at `/login` yourself before sharing the link.

### Crew web app (`/mobile`)

`public/mobile` is a static Expo export. It is baked to whichever Supabase URL was present when it was built. The copy currently in the repository points at the production project and must not be treated as a staging artifact.

Before any staging or production release, rebuild it for that environment:

```bash
npm run build:mobile
```

That command reads `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or the `EXPO_PUBLIC_` equivalents) and writes a fresh export to `public/mobile`. `npm run build:release` rebuilds `/mobile` and then runs `next build`. Do not deploy a branch whose `/mobile` bundle was built for a different Supabase project.
6. **Add your team.** In **People**, invite each person by email with their role. They sign up at `/login?mode=signup` with that email.
7. **Deploy.** Import the repo in [Vercel](https://vercel.com/new), add the three environment variables, deploy, then point a domain such as `app.rosenex.co` (or `rosenex.co`) at it.

## Editing content

Company facts and the project-type list are in `src/lib/company.ts`. The Bid Desk price list and templates are in `src/lib/bid.ts`. Those unit costs are 2025–26 Southern California starting points; replace them with Rosenex's own costs.

## Bid math

Direct cost → contingency → overhead → profit → bond & insurance, each compounding on the line before. The resulting markup factor is spread into each bid unit price; allowances carry at face value. Every step is shown beside the bid schedule.

## Cloudflare Workers

The app can run on Cloudflare Workers (free plan) with [`@opennextjs/cloudflare`](https://opennext.js.org/cloudflare) 1.21.0. That adapter builds with the same `next build` Vercel uses, then packages the output for the Workers runtime. `npm run build` is still `next build`, so the current Vercel project is unchanged. `npm run preview` and `npm run deploy` are the Workers commands.

vinext (Cloudflare's Vite reimplementation of Next.js) is the other option. It is still in beta, and it does not reproduce Next.js font optimization. This app loads Barlow through `next/font/google`, and it has to keep matching the Vercel deploy until cutover, so the OpenNext adapter is the one wired up here. It runs Next.js 16.5, including `src/proxy.ts` (Node middleware).

Workers free plan limit: the Worker script must be **3 MiB (3072 KiB) or smaller after gzip**. Static files, including `public/mobile`, are assets and are not part of that script limit. `npx wrangler deploy --dry-run` prints the gzip size. This branch is **1586 KiB gzipped** (7798 KiB uncompressed). With the open operations branches merged, including the `/mobile` export, it is **1692 KiB gzipped** (8454 KiB uncompressed).

When those branches merge, `tsconfig.json` conflicts on `exclude`. Keep both directories: `["node_modules", "cloudflare", "mobile"]`. `next.config.ts`, `README.md`, and `eslint.config.mjs` merge on their own. `vercel.json` stays; do not delete its cron until the Vercel project is removed.

### Daily reminders

`vercel.json` on the operations branches schedules `GET /api/cron/reminders` at `0 15 * * *` (15:00 UTC). `wrangler.jsonc` uses the same schedule as a Workers Cron Trigger. The trigger calls that same route. Leave the Vercel cron in place until the Vercel project is deleted. The database function `send_expiry_reminders()` is idempotent, so both running on the same day does not send a second reminder.

No secret is required. The route uses the publishable key, and the function is granted to the anonymous role. If you want the same lock Vercel Cron uses when `CRON_SECRET` is set, run `npx wrangler secret put CRON_SECRET` and enter a long random value (do not commit it). The Worker then sends `Authorization: Bearer <CRON_SECRET>` on the cron call and rejects other requests to `/api/cron/reminders`. The route itself does not read that header. Unset, the route stays publicly callable, which is how it behaves on Vercel today.

The route file arrives with the open operations pull requests. Until that file is on the branch you deploy, the cron runs and records a 404.

### Cut over from Vercel

Do this in the Cloudflare account **therosenex@gmail.com**. The live site stays on Vercel until the last step.

1. **Create the Worker.** In the [Cloudflare dashboard](https://dash.cloudflare.com/), open **Workers & Pages** and connect **Workers Builds** to this GitHub repository (`therosenex-create/rosenex-app`), production branch `main` (or whichever branch you are deploying). Build command: `npx opennextjs-cloudflare build`. Deploy command: `npx opennextjs-cloudflare deploy`. The Worker name in `wrangler.jsonc` is `rosenex-app`.
   Alternatively, from a checkout with the three public variables in the environment: `npm install` then `npm run deploy`. That uses Wrangler on your machine instead of Workers Builds.
2. **Set the public variables** on the Worker (Workers Builds → Settings → Environment variables, or `wrangler` vars) before the build. Next.js inlines `NEXT_PUBLIC_*` at build time.
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `NEXT_PUBLIC_SITE_URL` = `https://app.rosenex.co`
   These are the same three values as Vercel. Do not add a Supabase service-role key.
3. **Test the workers.dev URL** Cloudflare assigns (Workers & Pages → rosenex-app → the `*.workers.dev` link). Sign-in, a signed-out visit to `/portal` (it should redirect to `/login`), and `/auth/confirm` should respond. The workers.dev URL is public.
4. **Attach `app.rosenex.co`.** DNS for `rosenex.co` is **not** on Cloudflare. Nameservers are GoDaddy (`ns29.domaincontrol.com`, `ns30.domaincontrol.com`). `app.rosenex.co` is a CNAME to Vercel (`0966928dae0c6a31.vercel-dns-017.com`). A Worker Custom Domain only works when the zone is on the same Cloudflare account.
   - In Cloudflare, **Add a site** for `rosenex.co` on the account above. On the free plan, import or copy every existing GoDaddy record before changing nameservers. The public website is the apex `A` record (`rosenex.co` → `160.153.0.90`, `www` CNAME to the apex). Email is the three `mx*-usg2.ppe-hosted.com` MX records and the SPF TXT record. Re-copy from GoDaddy on the day you switch; do not rely on this list alone.
   - At GoDaddy, change the nameservers to the pair Cloudflare shows. Wait until Cloudflare says the zone is active.
   - Then Worker → **Settings → Domains & Routes → Add → Custom Domain** → `app.rosenex.co`. Cloudflare replaces the `app` record. Remove the old Vercel CNAME if it is still there.
   - Do not change nameservers until the copied records match GoDaddy, or rosenex.co and company email stop resolving.
5. **Supabase Auth.** In the Supabase project, **Authentication → URL Configuration**, add the workers.dev origin and `https://<worker>.workers.dev/auth/confirm` to Redirect URLs while you are testing. `https://app.rosenex.co/auth/confirm` should already be there. Site URL stays `https://app.rosenex.co`.
6. **Remove the Vercel project** after `https://app.rosenex.co` serves the Worker and sign-in works. That also stops the Vercel cron. The Workers cron keeps the 15:00 UTC reminder.
