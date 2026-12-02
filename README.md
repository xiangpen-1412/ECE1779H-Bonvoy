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
- Verified travelers can open a private conversation from another traveler's profile and read replies in **Messages**. The API requires a TLS connection and `ENABLE_PRIVATE_MESSAGING=true`.

A reliable demo sequence uses a verified account and an existing destination: sign in, create a story, reload it, interact with a second demo account, and show the saved/rated activity in Profile. Rehearse external autocomplete and image upload separately before presenting those as live.

## Account email and password recovery

- Registration saves a pending account before requesting verification delivery from Gmail. An API response with `MAIL_DELIVERY_FAILED` means that attempt failed. Wait 60 seconds before using **Resend verification email**. A resend can return a generic success response when the account is already verified, missing, or still in the cooldown. The backend logs the Gmail stage (`oauth` or `send`) and HTTP status when available. Gmail acceptance confirms it received the send request. The recipient’s mailbox determines final delivery.
- The production login page checks `/api/auth/password-recovery-status` before showing **Forgot password?**. Recovery requires `BONVOY_PASSWORD_RESET_ENABLED=true`, `BONVOY_BACKEND_TLS_ENABLED=true`, and a canonical HTTPS `FRONTEND_ORIGIN`.
- Eligible, verified accounts receive a link that expires in 20 minutes. Responses for eligible and ineligible addresses use the same copy. Each account can receive one request per minute and up to three per hour. Each recovery endpoint also limits request volume per source address as seen by the API. Resetting the password consumes all active reset links and revokes existing sessions. Sign in again with the new password.

## Production backend TLS

The nginx proxy authenticates `backend.bonvoy.svc:4443` against the CA in ConfigMap `bonvoy-backend-trust` (`ca.crt`). Node reads its certificate and key from Secret `bonvoy-backend-tls` using `HTTPS_CERT_PATH` and `HTTPS_KEY_PATH`. With `HTTPS_PORT=4443`, port 4000 remains available for the readiness probe.

Apply `kubectl apply -k k8s/backend-tls` to install the leaf renewal job in the Bonvoy cluster. On a new cluster, first provision the private CA as TLS Secret `bonvoy-backend-ca`, publish its certificate in the trust ConfigMap, and provision the initial server TLS Secret with the `backend.bonvoy.svc` DNS SAN. The job checks daily, renews below 30 days, and rolls the backend to load the renewed leaf. To rotate the CA, distribute a bundle containing both public CA certificates to nginx first, rotate the issuer and server certificate, verify the proxy, then remove the retired CA.

## Checks

- Backend: `npm run db:generate`, `npm run typecheck`, `npm run build`.
- Account email: migrate an empty disposable loopback PostgreSQL database named `bonvoy_auth_smoke`. With `openssl` on the path, run `AUTH_SMOKE_DATABASE_URL=postgresql://bonvoy@127.0.0.1:5432/bonvoy_auth_smoke node --import tsx scripts/smoke-auth-recovery.mjs` from `backend/`, adjusting the local connection as needed. The test uses synthetic addresses, a temporary TLS certificate, and a local mail catcher. Add `--registration-only` to check the registration and resend flow separately.
- Frontend: `npm run lint`, `npx tsc --noEmit`, `npm run build`.
- With the frontend running and Playwright resolvable, run `node frontend/scripts/smoke-composer.mjs` from the repository root for a provider-boundary replay. See the script's environment options. This does not contact real Geoapify or Spaces.

Install dependencies and run checks separately in the two packages. Manage Git from the repository root.
