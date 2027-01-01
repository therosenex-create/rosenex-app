# After Apple approves the developer account

Apple Developer enrollment MMZS8877KQ is still pending. Do these steps only after Apple approves it. This checklist does not create accounts, buy a plan, or submit the app.

## Costs to expect

- Apple Developer Program: paid annual membership. The Owner pays this. Do not start a new enrollment from here.
- Expo account: the free plan can create a project. EAS Build has a free tier with limited builds. A paid Expo plan is optional and is not required to start. Do not buy a plan unless the Owner asks.
- App Store listing: no separate Apple fee beyond the developer membership for a free app.

## Steps

1. Owner confirms Apple approved enrollment MMZS8877KQ and that the legal entity matches Rosenex.
2. Owner creates or signs in to the Expo account. Do not create it from an agent session.
3. In `mobile/`, run `npx eas-cli@latest login`, then `npx eas-cli@latest init`. This links bundle ID `co.rosenex.crew`. It does not submit the app.
4. In the Expo project, create public environment variables for `development`, `preview`, and `production`:
   - `EXPO_PUBLIC_SUPABASE_URL`
   - `EXPO_PUBLIC_SUPABASE_KEY`
   - `EXPO_PUBLIC_SITE_URL`
   Preview must use the staging Supabase project and the staging site. Production values wait for the production release approval. Use plaintext or sensitive visibility. Do not store a service-role key here.
5. Owner signs in to Apple when EAS asks, and lets EAS create the distribution certificate and provisioning profile for `co.rosenex.crew`.
6. First build, staging only: `npx eas-cli@latest build --profile preview --platform ios`.
7. Install that build on a registered iPhone. Check sign-in, Face ID, check-in, check-out, the location disclosure, and that location is not requested at any other time.
8. Production build, only after Owner approval: `npx eas-cli@latest build --profile production --platform ios`.
9. Upload to TestFlight internal testing. Add only the Owner and named internal testers. External TestFlight review is a separate choice.
10. Publish the privacy policy page, confirm the support URL, create the reviewer account, and upload the screenshots.
11. Submit for App Review only after the Owner says to submit.

## Still blocked before these steps

- Apple approval of MMZS8877KQ: Apple.
- Expo login, Apple credentials, build, TestFlight, and submission: Owner.
- Privacy policy publication: Owner. The draft is in this folder and is not live.
- Reviewer account: Owner. Do not create it in production from this work.
