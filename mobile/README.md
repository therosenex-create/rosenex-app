# Rosenex Crew (iPhone app)

Employee app for Rosenex: sign in, Face ID unlock, check in and check out, and the default 12:00 to 12:30 meal confirmed at check-out. Built with Expo SDK 58, React Native, and TypeScript.

Location is captured only at check-in and check-out. The app does not track location in the background or while the employee is off duty. Each reading stores accuracy in meters when the phone provides it.

The app does not calculate pay. Hours on the phone are a preview.

## Commands

```bash
npm install
npm test
npm run typecheck
npx expo lint
npx expo start
```

Copy `.env.example` to `.env.local` and fill in the staging public URL and publishable key. The app refuses to start if those public values are missing. It does not fall back to a production project.

## Builds (EAS)

Profiles are in `eas.json`:

- `development` reads the EAS `development` environment.
- `preview` is the staging build and reads the EAS `preview` environment.
- `production` reads the EAS `production` environment.

Each environment needs the public values `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY`. Preview must use the staging project. Do not put a service-role key in EAS client variables.

Bundle ID: `co.rosenex.crew`.

Apple Developer enrollment and the Expo account are still owner steps. See `docs/app-store/POST_APPROVAL.md`.
