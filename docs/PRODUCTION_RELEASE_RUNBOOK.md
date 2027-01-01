# Production release runbook for PR #13

This runbook is waiting on Owner approval. Do not merge, deploy, or change production until the Owner says to run it.

Production Supabase is a separate project from staging `khnyjwrfnltblqqfwekn`. This document does not apply anything.

## Before any change

1. Owner approves the production release in writing.
2. Confirm a current production backup or point-in-time restore exists, and record the backup time. If backup or PITR is not available, stop.
3. Read the production migration history. Do not guess which files are already applied.
4. Confirm Walter’s staging shift is irrelevant to production and is not part of this release.
5. Do not re-apply `0004_phase3_approvals.sql`.

## Migration order

Apply only files the production history shows are missing. The expected pending set, if production is still on `0001` through `0015`, is:

1. `supabase/migrations/0016_staging_security_accuracy.sql`
2. `supabase/migrations/0017_gps_attendance_verification.sql`
3. `supabase/migrations/0018_gps_accuracy_review.sql`
4. `supabase/migrations/0019_attendance_writer_lock.sql`
5. `supabase/migrations/0020_admin_offline_location.sql`
6. `supabase/migrations/0021_admin_punch_source_guard.sql`
7. `supabase/migrations/0022_admin_closed_punch.sql`

`0016` is required before the later attendance and security gates. Its header says not to apply it to production from the app repo until Rosenex reviews it. That review is part of the Owner approval.

DIR scripts in `supabase/staging/` are staging-only. Do not run them on production.

Do not invent jobsite coordinates. Projects stay **Geofence not set** until the CEO enters an approved boundary.

## Deploy

1. Merge only after the Owner approves the merge. This runbook does not merge PR #13.
2. Set production public environment variables on the production host. Do not copy staging keys into production.
3. Rebuild `public/mobile` with the production public URL and publishable key. The committed staging bundle must not be the production artifact.
4. Deploy the web app with the existing production deploy path. Do not deploy from this staging task.

## Verification

- Sign-in works for the CEO with two-factor.
- Finance, accounting, and payroll stay closed without that administrator session.
- Executives cannot open safety records or communications history.
- A crew check-in stores location and accuracy, or a review reason. No project is marked verified without an approved boundary.
- Adding a missing punch stores source `Admin` and is not GPS-verified.
- An administrator close keeps the original source label.
- Hours screens show hours only. No wage, rate, or tax is calculated.
- The public address remains P.O. Box 720254, San Diego, CA 92172.

## Rollback

1. Stop if a migration fails. Do not continue to the next file.
2. Restore the production database from the backup taken in the first step, or use point-in-time restore to the recorded time.
3. Redeploy the previous production web build.
4. Do not “fix” a punch by editing or deleting it in place.

## Kudu test-punch exclusion

This is a separate Owner-approved step. It is not part of the migration set.

The Dec 25, 2026 10:31 PM PT check-in on SDZWA Kudu & Okapi was a test. After the Owner approves that exclusion:

1. Find that punch on production. Do not use the staging stand-in punch.
2. Exclude it from hours with the CEO two-factor exclusion action and a written reason.
3. Confirm the original punch is still stored, marked excluded, and absent from hour totals.
4. Do not delete or edit the punch in place.

Until that approval, leave the production punch untouched.
