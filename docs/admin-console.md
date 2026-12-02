# Admin console

The admin console uses its existing separate administrator session. All new API endpoints run behind `requireAdminAuth`; changes and backup download-link requests also require a trusted origin. Existing API request reporting is unchanged.

## Run and deploy

1. Generate the Prisma client: `cd backend && npm run db:generate`.
2. Apply `20261202000000_admin_console` to the intended database with `npm run db:deploy`. This adds nullable post moderation fields and a new audit table; existing posts remain published.
3. Configure the integrations below on the backend. Never use `NEXT_PUBLIC_` variables for these secrets.
4. Build the backend and frontend normally. The current deployment command runs migrations before starting the backend.

The deployment workflow updates container images only. Apply the updated `k8s/backend-deployment.yaml` through your normal manifest deployment process if using the optional `admin-integrations` Secret. Alternatively, add the variables to the existing `backend-env` Secret's `app.env` file. No cluster changes are performed by the code change itself.

## GitHub Actions

- `ADMIN_GITHUB_REPOSITORY`: `xiangpen-1412/ECE1779H-Bonvoy` by default. Set to `Jett-Lu/ECE1779H-Bonvoy` to inspect the fork instead.
- `ADMIN_GITHUB_TOKEN`: a server-side GitHub token with Actions **read** access to that repository, required for private repositories. Use an expiring fine-grained token or an installation token supplied by your existing secret-management process.

The current repository has one workflow deploying both applications. The console lists actual workflow runs, with branch/result filters, paging, latest-attempt job details and step outcomes. It does not mistake a successful arbitrary workflow for a deployed release. Full raw logs remain linked on GitHub. Successful API responses are cached for 15 seconds per backend process. Filtered GitHub searches have a 1,000-result limit, which is surfaced in the UI; clearing filters allows paging through retained history.

## Backup files

The existing CronJob stores files in DigitalOcean Spaces at `postgres-backups/bonvoy-1.dump` through `bonvoy-7.dump` (Monday through Sunday). Each weekday key is replaced weekly after a successful upload. Kubernetes job records are separate from these files and do not imply that a particular historical snapshot is still retained.

Configure separate backup read credentials in `admin-integrations` or `backend-env`:

- `BACKUP_SPACES_ENDPOINT`: the HTTPS regional DigitalOcean Spaces endpoint used by the backup job.
- `BACKUP_SPACES_REGION`: signing region, default `us-east-1`.
- `BACKUP_SPACES_BUCKET`: the bucket used by the `backup-spaces` Secret.
- `BACKUP_SPACES_ACCESS_KEY_ID`
- `BACKUP_SPACES_SECRET_ACCESS_KEY`

Grant bucket listing restricted to the `postgres-backups/` prefix and object reads for those backup keys. Do not make the bucket public. The upload job uses `SPACES_ENDPOINT`, `SPACES_BUCKET` and AWS CLI credentials from `backup-spaces`; these are not automatically the same as image-storage credentials.

The console lists actual storage objects with size and upload time. Downloads first check the current object's ETag and then issue a private attachment URL valid for 60 seconds. If the weekly file was replaced or removed, the administrator must refresh the list. A weekly replacement after link creation may still cause that URL to serve the new file because the bucket uses mutable keys; immutable historical downloads require a separately designed retention/versioning change.

## Moderation

Posts can be suspended or restored independently of accounts, with a required reason. Suspension hides a post from feeds, searches, author listings/counts, bookmarks, detail, comments, like status and new image-link issuance. Existing signed image URLs expire under the original five-minute TTL. Authors can still edit or delete their own suspended posts, but editing does not clear the moderation fields. All posts in the current schema are published; there is no draft state to restore accidentally.

The activity log records actual account/post state transitions in the same database transaction, including administrator ID, target ID, action, reason and time. Repeated requests for the same state do not generate duplicate transitions. Historical actions before this migration are not backfilled.

## Verification

- `cd backend && npm run db:generate && npm run typecheck && npm run test:admin`
- `cd frontend && npx tsc --noEmit && npx eslint src/app/admin && npm run build`

Before production rollout, use a disposable database to verify migration and suspension/restoration end to end, and check Actions and backup downloads against the configured read-only integrations. No automated test uses production credentials or modifies the live cluster.

## Current local session

The working copy runs at `http://127.0.0.1:3102/admin` with the real backend at `127.0.0.1:4102`. Its fresh, persistent PGlite database uses PostgreSQL SQL execution on `127.0.0.1:55433`; it is separate from the earlier local demo and any deployed database. Runtime/data files are ignored under `.local/` and credentials are in ignored `backend/.env.local`.

Local-only seeded accounts: `admin@example.test` and `traveler@example.test`, password `BonvoyLocal2026!`. Do not use these accounts or credentials in a deployment.

All 19 migrations applied successfully. Run the real HTTP integration check from the repository root with:

```sh
node --env-file=backend/.env.local backend/tests/admin.integration.mjs
```

It checks authentication, admin-only access, invalid origin/reason rejection, individual post suspension, public feed/search/bookmark/detail visibility, restoration, audit attribution and logout. It creates and deletes its own disposable post. Backup storage is intentionally unconfigured in this local test; it verifies the explicit 503 configuration error. This does not validate live GitHub/Spaces access or Kubernetes monitoring. Those need the corresponding read credentials/cluster access. The local mail variables are placeholders; email delivery is not configured.

PGlite's socket adapter needs `maxConnections: 20` for the backend's pool and request logger. Native PostgreSQL/Docker verification is still separate because system shared-memory and Docker-socket access are unavailable in this session.
