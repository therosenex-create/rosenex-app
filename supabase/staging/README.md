# Staging-only database notes

These files are **not** numbered migrations. The app and CI do not apply them.

- `dir_registration_renewal_staging_only.sql` records the 26 December 2026 official DIR lookup for registration 2000011009. Apply it on **staging only**, after review. Do not apply it to production. Re-running it does not append the staging note again.
- `dir_2000005933_expiry_staging_only.sql` records the owner decision of 26 December 2026, 12:41 AM PT: set registration 2000005933 expiry to 2026-06-30 and keep status Expired. It does not change the stored start date. Apply it on **staging only**, after review. Do not apply it to production.
- `bid_to_project_staging_test.sql` adds one clearly labeled STAGING TEST awarded bid and one linked project so bid-to-project can be checked. Contract value and budget stay empty. Apply it on **staging only**. Undo with `bid_to_project_staging_test_undo.sql`.

Nothing in this folder was applied by the agent that prepared it.

## Crew web bundle

Do not deploy the committed `public/mobile` folder to staging. Rebuild it for the staging Supabase project with `npm run build:mobile` after the staging public keys are in the environment.
