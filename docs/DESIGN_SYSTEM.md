# Rosenex design system

This specification is the visual contract for the authenticated Rosenex application. Landing and sign-in keep their existing treatment. Every office, field, and crew surface follows the tokens below.

## Color

| Token | Value | Use |
| --- | --- | --- |
| Ink | `#1A1917` | Primary text, charcoal navigation |
| Ink soft | `#2B2926` | Secondary charcoal surfaces |
| Paper | `#F6F3EC` | App canvas |
| Paper raised | `#FFFDF9` | Cards and panels |
| Line | `#E4DDD0` | Hairline borders |
| Muted | `#6B675F` | Secondary text |
| Bronze | `#96764E` | Accent, focus, active navigation |
| Bronze deep | `#7F623E` | Links and primary actions |
| Forest | `#214235` | Positive status, progress |
| Sand | `#F4EDE3` | Attention wash |

Do not introduce a second accent family. Missing figures stay labeled `Not entered`. Restricted figures stay labeled as restricted.

## Typography

- Family: Plus Jakarta Sans, weights 400, 500, and 600.
- Page title: 30–42px, medium, tight tracking.
- Section title: 22px, medium.
- Body: 15px.
- Eyebrow: 11px, uppercase, 0.16em tracking, bronze deep.
- Numeric values use tabular figures.

## Shape

- Cards: 20px radius, warm raised surface, soft shadow.
- Buttons and pills: full capsule.
- KPI indicators: circular rings, 72px on the dashboard and 36px in compact tiles.
- Progress: 8px rounded track, forest fill.
- Charts: rounded bars, circular donuts, no decorative empty charts.

## Components

- Primary button: charcoal capsule.
- Bronze button: bronze-deep capsule.
- Secondary button: raised capsule with a line border.
- Card: raised surface, 20px radius, 20px padding.
- Status: capsule pill. Forest for complete or awarded, bronze for attention, charcoal for in progress.
- Empty state: plain sentence. No invented totals and no fake media controls.

## Navigation

- Desktop sidebar: charcoal, 248px expanded and 72px collapsed. Active item uses a bronze wash.
- Header: warm translucent bar with search, notifications, and account.
- Phone: bottom navigation stays one line, with clearance so it does not cover content.
- Project and safety tabs scroll sideways on a phone.

## Breakpoints

- Phone: below 768px.
- Tablet: 768px to 1023px. Compact sidebar.
- Desktop: 1024px and above. Full sidebar.
- Wide: 1280px. Tables must show their last column without a hidden sideways scroll.

## Motion

- Color, shadow, and width transitions: 180ms.
- Progress and ring fills: 300ms.
- `prefers-reduced-motion: reduce` disables animation.

## Data honesty

Charts, rings, and progress bars render only stored counts and amounts. A ring with no denominator stays empty and says so. A media player appears only when a real stored file URL exists. Otherwise the page shows an empty state.
