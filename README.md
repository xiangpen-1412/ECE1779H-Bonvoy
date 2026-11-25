# Bonvoy

Bonvoy is a travel journal with a Next.js frontend and an Express API backed by PostgreSQL and Prisma. The integration uses the Team 21 backend contract from commit `7fbf9c6`, with its original routes and migrations.

## Local setup

Use Node.js 24 and npm. Install dependencies with `npm ci` separately in `frontend/` and `backend/`. Copy the checked-in `.env.example` files to `.env.local` **in their respective directories** and supply development values through the team's approved secret-sharing process. Never commit `.env.local`, inspect it in recordings, or share its contents in slides.

1. For a **new disposable local database**, from `backend/` run `npm run db:deploy` then `npm run db:generate`. Do not reapply migrations to the team's shared development DB for a demo.
2. Start the API with `npm run dev` in `backend/`. Check `http://localhost:4000/health` for transport readiness; this is not a database or provider check.
3. Start the UI with `npm run dev` in `frontend/` and open `http://localhost:3000`. The frontend host must match the backend's `FRONTEND_ORIGIN`; `NEXT_PUBLIC_API_BASE_URL` is read at frontend build time. Stick to one hostname instead of mixing `localhost` and `127.0.0.1`.
4. Sign in with a dedicated team demo account. For manual grading, provide authorized test-account instructions separately, not in this repository. For a production build run `npm run build` and `npm start` in each application.

## Feature boundaries and demo

- Login and refresh use the API's HTTP-only refresh cookie. The access token remains in browser memory. The journal API requires an authenticated session.
- A story can be published without a location or photo. A saved destination uses a local UUID; an autocomplete result uses its distinct external ID. Never send both.
- A photo is a second, multipart request, after the story has been created. Retry a failed photo upload without creating another story. The current backend supports adding and replacing a photo, not removing a stored photo by itself.
- Geoapify is used only for external place lookup and destination import. DigitalOcean Spaces is used for image uploads and signed viewing links. The Gmail API sends registration verification emails over HTTPS. The backend uses GMAIL_USER, GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, and GMAIL_REFRESH_TOKEN. These credentials stay on the API side. Test provider health on the presentation machine; do not assume that a healthy Express endpoint proves these work.
- Direct messages are not part of the Bonvoy API handoff. The integrated UI hides that navigation and direct URLs explain unavailability. The original implementation remains in the source feature branch; it was not dropped or merged into these migrations.

A reliable demo sequence uses a verified account and an existing destination: sign in, create a story, reload it, interact with a second demo account, and show the saved/rated activity in Profile. Rehearse external autocomplete and image upload separately before presenting those as live.

## Checks

- Backend: `npm run db:generate`, `npm run typecheck`, `npm run build`.
- Frontend: `npm run lint`, `npx tsc --noEmit`, `npm run build`.
- With the frontend running and Playwright resolvable, run `node frontend/scripts/smoke-composer.mjs` from the repository root for a provider-boundary replay. See the script's environment options. This does not contact real Geoapify or Spaces.

Install dependencies and run checks separately in the two packages. Manage Git from the repository root.
