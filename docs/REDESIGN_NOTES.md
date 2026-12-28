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

## Unfinished

- Project finance line tables and the pay-app schedule remain dense tables inside the design system.
- No staging sample video was uploaded. Players work only when a real stored file exists.
- Staging retest of the signed-in redesign is still required.
