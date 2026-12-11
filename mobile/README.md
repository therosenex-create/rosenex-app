# Rosenex Crew (iPhone app)

Employee app for Rosenex: sign in, Face ID unlock, clock in and out, and the
default 12:00 to 12:30 meal confirmed at clock-out. Built with Expo SDK 58,
React Native and TypeScript on the same Supabase project as app.rosenex.co.

## Commands

```bash
npm install
npm test           # meal and time rules (node --test)
npm run typecheck
npx eslint .
npx expo start     # dev server (needs a development build for Face ID)
```

## Database

Clocking in and out works on today's live database. Meal answers save once
`supabase/drafts/0007_crew_foundation.sql` is applied to production (needs the
owner's OK). Until then the app still saves the punch and pays the full shift,
and tells the employee the meal answer was not saved.

## Builds (EAS)

Profiles are in `eas.json`: `development` (dev client on registered phones),
`preview` (internal), `production` (TestFlight / App Store, Unlisted).
Before the first build Rosenex must:

1. Enroll in the Apple Developer Program as an organization (needs a D-U-N-S number).
2. Create a free Expo account and run `npx eas-cli@latest init` once to link the project.
3. Run `npx eas-cli@latest build --profile development --platform ios` and sign in to Apple when asked.

Bundle ID: `co.rosenex.crew`.
