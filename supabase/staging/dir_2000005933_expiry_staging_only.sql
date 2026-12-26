-- =====================================================================
-- STAGING ONLY. Do not apply to production. Do not run from the app.
-- Rosenex reviews this note and applies it on staging after approval.
-- =====================================================================
-- Owner decision, 26 December 2026, 12:41 AM PT:
--   Correct the stored expiration date for DIR registration 2000005933
--   to 2026-06-30, to match the official DIR record, and keep its
--   status Expired.
--
-- Official DIR record for the older sole-proprietorship registration:
--   2000005933, period 2025-07-01 through 2026-06-30,
--   Registration Expired.
--
-- The app previously stored expires_on 2025-06-30. This script changes
-- only that stored date, plus issued_on when it is empty or still the
-- earlier period start. Displayed status is derived from the expiry
-- date, so 2026-06-30 still reads Expired after 2026-06-30.
--
-- This file does not change registration 2000011009.
-- =====================================================================

update public.dir_registrations
   set issued_on = coalesce(issued_on, date '2025-07-01'),
       expires_on = date '2026-06-30',
       confirmed_renewal_on = null,
       status = 'Expired',
       confirmation_source = 'Official DIR contractor search, 2026-12-26: 2000005933 Registration Expired, 2025-07-01 through 2026-06-30',
       notes = concat_ws(
         ' · ',
         nullif(notes, ''),
         'Staging note 2026-12-26: owner decision corrected stored expiry from 2025-06-30 to 2026-06-30 to match official DIR. Status remains Expired. Display status is still derived from the expiry date.'
       ),
       reminder_stage = 999,
       reminded_at = null,
       updated_at = now()
 where registration_no = '2000005933';
