# Rosenex app

Company website, customer bid portal, crew time clock and admin Bid Desk for Rosenex (rosenex.co).

**Stack:** Next.js 16 (App Router) · Supabase (email logins, Postgres with row-level security, file storage) · Tailwind CSS 4. Deploys to Vercel.

## Who sees what

| Area | Who | What they do |
| --- | --- | --- |
| Website `/`, `/about`, `/services`, `/projects`, `/contact` | Everyone | Company pages. The contact form saves leads to the admin inbox. |
| Bid portal `/portal` | Customers (anyone who signs up) | Submit bid / quote requests with plans and specs, follow status, see the quote, accept it. |
| Crew `/crew` | Employees | Clock in/out by job, breaks, optional GPS stamp, weekly hours, company board. |
| Admin `/admin` | Admins | Dashboard, Bid Desk estimating, requests & leads, crew time (CSV export, punch edits), jobs, team roles, board. |

Security is enforced in the database (see `supabase/migrations/0001_init.sql`): customers only see their own requests and files, employees can't backdate punches, only admins change roles or see bids.

## Setup (about 20 minutes)

1. **Supabase project.** Create a free project at [supabase.com](https://supabase.com). Open **SQL Editor > New query**, paste all of `supabase/migrations/0001_init.sql`, and press **Run**.
2. **Auth settings.** In **Authentication > URL Configuration**, set Site URL to your domain (for example `https://app.rosenex.co`) and add `https://app.rosenex.co/auth/confirm` to Redirect URLs. Optional: under **Authentication > Emails > SMTP**, send from `info@rosenex.co` instead of Supabase's test mailer, which is rate-limited.
3. **Keys.** From **Project Settings > API Keys**, copy the project URL and the publishable key into `.env.local` (see `.env.example`).
4. **Run locally:** `npm install` then `npm run dev`, and open http://localhost:3000.
5. **Become admin.** The **first account created is made admin automatically**. Sign up at `/login` yourself before sharing the link.
6. **Add your crew.** Employees sign up at `/login`, then you switch them to **employee** in **Admin > Team & customers**.
7. **Deploy.** Import the repo in [Vercel](https://vercel.com/new), add the three environment variables, deploy, then point a domain such as `app.rosenex.co` (or `rosenex.co`) at it.

## Editing content

Company text, services, projects and licenses are in `src/lib/site.ts`. The Bid Desk price list and templates are in `src/lib/bid.ts`. Those unit costs are 2025–26 Southern California starting points; replace them with Rosenex's own costs.

## Bid math

Direct cost → contingency → overhead → profit → bond & insurance, each compounding on the line before. The resulting markup factor is spread into each bid unit price; allowances carry at face value. Every step is shown beside the bid schedule.
