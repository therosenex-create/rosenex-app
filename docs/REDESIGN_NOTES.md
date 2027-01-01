# Redesign notes

## Before

Authenticated screens used plain white cards, square buttons, a white sidebar, and table-first lists. The executive dashboard already had charts, but the surrounding layout still read as a basic administrative site.

## After

- One design system is documented in `docs/DESIGN_SYSTEM.md` and applied through the authenticated canvas.
- The sidebar is charcoal. Cards use a 20px radius, warm surfaces, and soft shadow. Buttons are capsules.
- Executive Overview adds circular indicators from stored project, bid, hour, and task counts. Financial figures still come only from stored records, and missing amounts stay `Not entered`.
- Projects and bids use cards that keep the same fields the tables showed.
- Project files, safety training, and compliance documents render a real image, video, or audio player when a stored playable file exists. Otherwise the page says none are stored.
- Phone bottom navigation is a floating bar and still leaves clearance above content.
- Landing and sign-in were left unchanged.

## Screenshots

Signed-in before-and-after screenshots need a staging login. This environment does not have one, so sign-in redirects are not presented as signed-in screens.

## Second pass

- Inquiries, tasks, approvals, portal requests, accounting accounts, ledger, and vendors, the audit log, finance lists, safety training, attendance, DIR eCPR, and project tasks, reports, and files now use record cards.
- Daily report photos and videos use the working media player.
- Weekly hour grids remain tables because a day-by-day hours matrix is the right tool. They sit in the design-system table shell.
- The People desktop table remains so Since dates stay fully visible at 1280px.
- Crew home has a field-desk header, and shared crew cards and buttons follow the design system.

## Third pass

- Portal bid requests, the crew schedule, crew recent shifts, communications lists, project finance lines, change orders, pay applications, and job costs now use record cards.
- The pay-application continuation sheet uses line cards so each billing amount is entered once.
- Weekly hour grids remain tables because a day-by-day hours matrix is the right tool.
- The People desktop table remains so Since dates stay fully visible at 1280px.

## Unfinished

- No staging sample video was uploaded. Players work only when a real stored file exists.
- Signed-in redesign screenshots still need a staging login.

## Retest 19

- Finance shows a stored A/R aging chart and labels the stored snapshot when the open total, current bucket, and a negative bucket disagree. No reconciled number is calculated.
- Projects show a status chart and a schedule-elapsed bar only when stored start and finish dates exist.
- Payroll shows stored batch counts. It does not calculate pay.
- Safety shows stored record counts. Executives still see restricted labels.
- Missing client, manager, and schedule values say Not entered.
## Retest 17 fixes

- Compliance edit fields stay inside the phone card, including long file names.
- The bid schedule uses line cards on a phone, so description, extended amount, and total stay visible.
- Dashboard rings no longer claim 100% without a stored comparison, and duplicate project and hour tiles were removed.
- Finance receivables use the stored A/R snapshot when one exists. Aging tiles say Not entered when there are no pay applications.
- HEIC photos say the browser cannot display them and offer the stored file.
## Retest 18 fixes

- Empty dash rings were removed. The dashboard opening view shows project progress, the stored financial chart, pending approvals, and deadlines. Awarded contracts appear once.
- Finance aging tiles read the stored A/R snapshot buckets. Unpaid pay applications no longer say nothing is outstanding as if the receivables figure were zero.
- Project cards show task-completion bars from stored tasks. The bid desk shows a status pipeline from stored bid counts.
- The price-list select stays inside the bid card on a phone.
- Staging storage has no video file, and this environment has no staging upload login. The player remains untested.

- Staging retest of the signed-in redesign is still required.
