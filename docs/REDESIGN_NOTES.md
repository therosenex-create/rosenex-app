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

## Unfinished

- Detail screens that are still table-first, including accounting ledgers, audit log, and some safety registers, inherit the new canvas but were not individually recomposed.
- The Expo crew screens inherit the updated theme and header type. A full native layout redesign of every crew screen is not finished.
- No staging sample video was uploaded. Players work only when a real stored file exists.
- Staging retest of the signed-in redesign is still required.
