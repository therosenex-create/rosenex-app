-- STAGING ONLY. Do not apply to production (jvkvkxgaiwjbkrfwaoaf).
-- Clearly labeled test records so bid-to-project linking can be checked on staging.
-- Contract value and budget stay empty. No financial figures are invented.
-- Re-running this file does not create a second copy.
-- Reverse with bid_to_project_staging_test_undo.sql.

begin;

insert into public.bids (
  id, name, agency, bid_no, location, due_date, status, estimator, eng_estimate, notes, items
)
select
  'aaaaaaaa-bbbb-4ccc-8ddd-000000000001'::uuid,
  'STAGING TEST bid-to-project link',
  'STAGING TEST agency',
  'STAGING-TEST-BID-001',
  'San Diego',
  '2026-12-31',
  'Awarded',
  'STAGING TEST',
  null,
  'STAGING TEST record for bid-to-project verification. Not a real bid. Safe to delete with the undo script.',
  '[]'::jsonb
where not exists (
  select 1 from public.bids where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000001'::uuid
);

insert into public.jobs (
  id, name, location, bid_id, job_no, client, description, status, contract_value, budget, prevailing_wage
)
select
  'aaaaaaaa-bbbb-4ccc-8ddd-000000000002'::uuid,
  'STAGING TEST bid-to-project link',
  'San Diego',
  'aaaaaaaa-bbbb-4ccc-8ddd-000000000001'::uuid,
  'STAGING-TEST-BID-001',
  'STAGING TEST agency',
  'STAGING TEST project created only to verify the awarded-bid link. Not a real job.',
  'Active',
  null,
  null,
  false
where not exists (
  select 1 from public.jobs where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000002'::uuid
);

commit;
