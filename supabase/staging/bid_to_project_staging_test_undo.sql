-- STAGING ONLY. Removes the labeled STAGING TEST bid and project created by
-- bid_to_project_staging_test.sql. Does not touch any other bid, project, or punch.

begin;

delete from public.jobs
where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000002'::uuid
  and name = 'STAGING TEST bid-to-project link';

delete from public.bids
where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000001'::uuid
  and name = 'STAGING TEST bid-to-project link';

commit;
