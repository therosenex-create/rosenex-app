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
6. **Add your team.** In **People**, invite each person by email with their role. They sign up at `/login?mode=signup` with that email.
7. **Deploy.** Import the repo in [Vercel](https://vercel.com/new), add the three environment variables, deploy, then point a domain such as `app.rosenex.co` (or `rosenex.co`) at it.

## Editing content

Company facts and the project-type list are in `src/lib/company.ts`. The Bid Desk price list and templates are in `src/lib/bid.ts`. Those unit costs are 2025–26 Southern California starting points; replace them with Rosenex's own costs.

## Bid math

Direct cost → contingency → overhead → profit → bond & insurance, each compounding on the line before. The resulting markup factor is spread into each bid unit price; allowances carry at face value. Every step is shown beside the bid schedule.
