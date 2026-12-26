# Staging-only database notes

These files are **not** numbered migrations. The app and CI do not apply them.

- `dir_registration_renewal_staging_only.sql` records the 26 December 2026 official DIR lookup for registration 2000011009. Apply it on **staging only**, after review. Do not apply it to production.
- Registration 2000005933 is documented here as a discrepancy. Do not rewrite that stored expiry until the CEO confirms the correction.

Nothing in this folder was applied by the agent that prepared it.
