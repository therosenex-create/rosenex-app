-- =====================================================================
-- STAGING ONLY. Do not apply to production. Do not run from the app.
-- Rosenex reviews this note and applies it on staging after approval.
-- =====================================================================
-- Official California DIR Public Works contractor search, checked
-- 26 December 2026:
--   Registration 2000011009, Rosenex, S corp, CSLB 1135412
--   Status: DIR Approved
--   Period: 2026-07-01 through 2027-06-30
--
-- Displayed status in the app is derived from the expiry date, never
-- from a stored "Current" label. After this staging update, 2027-06-30
-- is still in the future on 2026-12-26, so the page may show Current
-- because the date is current, not because the stored status says so.
--
-- This file updates only registration 2000011009.
-- Registration 2000005933 is corrected by the separate staging script
-- dir_2000005933_expiry_staging_only.sql, after the owner decision of
-- 26 December 2026, 12:41 AM PT.
-- =====================================================================

update public.dir_registrations
   set issued_on = date '2026-07-01',
       expires_on = date '2027-06-30',
       confirmed_renewal_on = date '2027-06-30',
       confirmation_source = 'Official DIR contractor search, 2026-12-26: DIR Approved, 2026-07-01 through 2027-06-30',
       notes = case
         when coalesce(notes, '') like '%Staging note 2026-12-26: official DIR search confirmed 2000011009%'
           then notes
         else concat_ws(
           ' · ',
           nullif(notes, ''),
           'Staging note 2026-12-26: official DIR search confirmed 2000011009 DIR Approved for 2026-07-01 through 2027-06-30. Display status is still derived from the expiry date.'
         )
       end,
       reminder_stage = 999,
       reminded_at = null,
       updated_at = now()
 where registration_no = '2000011009';

-- 2000005933 is not updated by this file.
