# Bonvoy | ECE1779 Cloud Computing

[Administrator console](https://104.248.107.19/admin) · [Traveler site](https://104.248.107.19/) · [Deployment history](https://github.com/xiangpen-1412/ECE1779H-Bonvoy/actions/workflows/deploy.yaml)

ECE1779 project of Bonvoy is the administrator platform and cloud implementation of a travel journal. The administrator would need to ask practical questions when there is a release going on. Did this revision make it to the cluster? Are the application pods deployed? If a user mentions that a particular post is missing, was it an API problem, a moderator action or was the post not recovered? The console brings together workload status, API calls, moderation history, release information and backup possibilities.

The travel journal offers a stateful workload to address the aforementioned questions. The story is associated with a single URL between releases, its text and owner are stored in PostgreSQL database, its images are stored in DigitalOcean Spaces. This enables following the single familiar process from browser request until persistent storage. The original idea for this project was called RoamCircle.

## Team

| Member | Student number              | Preferred email               |
| --- |-----------------------------|-------------------------------|
| Xiangpeng Ji | 1012482225                  | xiangpeng.ji@mail.utoronto.ca |
| Jett Lu | 1013970268 | jett.lu@mail.utoronto.ca |

The travel application and some of its frontend and API code are shared with the ECE1724 Web project. This report covers the ECE1779 repository and its cloud work, including container images, Kubernetes networking, persistent storage, deployment automation, operational monitoring and database recovery.

## What we set out to build

Our goal was to give the team a repeatable way to run the service locally with Docker Compose, deploy it to DigitalOcean Kubernetes and investigate its behavior after a release. We chose two operations that an administrator would need even for a small deployment: tracing the running version back to a Git commit, and recovering application data from a backup outside the database volume.

### Architecture and storage

| Component | Implementation | Responsibility |
| --- | --- | --- |
| Web client | Next.js, React, TypeScript | Renders the journal, manages the signed-in session in the browser and sends requests to the API. |
| Public entry point | nginx on DigitalOcean Kubernetes | Accepts HTTPS on the public address. Routes page traffic to the frontend Service and requests under `/api/` to the backend Service. |
| Application API | Express on Node.js 24, Prisma | Validates requests, enforces ownership and membership, and writes application records. The production proxy also verifies the backend service certificate. |
| Relational database | PostgreSQL 16 | Stores accounts, sessions, posts, comments, follows, ratings and image references. A StatefulSet mounts the `postgres-data` PersistentVolumeClaim backed by DigitalOcean block storage. |
| Object storage | DigitalOcean Spaces | Holds private uploaded images. The API checks access and issues a short-lived signed URL. A separate scheduled job writes database dumps to a private backup prefix. |
| External services | Geoapify and Gmail API | Resolve external place selections and deliver account verification mail. Each integration runs on the server. |

Consider a post about Banff. Choosing a result from place search gives the API an external place identifier. The API resolves that selection and links the post to a local destination. It can then return a stable post ID before the browser uploads a photo. A failed upload can be retried against that ID. If the author adds more photos, older clients can still read the original cover. The gallery supports up to eight photos, uploaded individually, so each request fits the proxy’s body-size limit.

The checked-in Kubernetes manifests specify two frontend replicas, one API replica and one PostgreSQL instance. Services give the proxy a stable destination as application pods change. The database has a 1 GiB claim, and the photo bytes live in Spaces. Replacing an application pod therefore does not require copying a local media directory. The single database instance is a capacity and availability limit of this course deployment. [Kubernetes manifests](https://github.com/xiangpen-1412/ECE1779H-Bonvoy/tree/main/k8s)

## User guide

### Administrator walkthrough

1. Open the administrator console at `/admin` and sign in with an administrator account. Start in Overview. Check the ready replicas for the frontend and API, then inspect the PostgreSQL workload and its volume claim. This is a useful first check when several users report a problem at once.
2. For a report about one failed action, open Requests. Locate the route and time of the request, and inspect its status. For a missing story, check Posts and the moderation activity before treating it as a storage problem. A suspension is recorded with a reason and can be reversed.
3. After a release, open Actions, select the relevant workflow run and inspect the build and rollout steps. Compare the commit shown there with the revision you intended to deploy. The backend’s GitHub integration needs read access to the repository.
4. In Backups, check the timestamp and size of the retained object for the intended weekday. An authorized administrator can request a short-lived download link. Recovery is a separate operation into a new database, described below. [Console configuration](docs/admin-console.md)

![Bonvoy administrator console](docs/admin-console-preview.png)

### Traveler workflow for checking the service

1. **Sign in.** Open the live site and use a verified traveler account. To create an account, register with an email address you can check and open the verification link before signing in. The browser keeps the access token in memory and uses an HTTP-only cookie to renew the session.
2. **Publish a story.** Open the new-post page, enter a title and a short travel note, and optionally select a destination or attach photos. Publish it and copy its detail URL. Reload that URL to check that the saved post and its author are returned by the application. For a photo, also open the detail view and check the actual image.
3. **Find it again.** Search in Explore by story text or destination. Open a result and bookmark it. Go to Saved and reopen the same story. A second traveler can like it or leave a comment. Signing back in as the author lets you check the interaction from the other side.
4. **Try the social features.** From another traveler’s profile, open the friend or conversation controls. Private and group messages depend on membership and the secure messaging configuration. Use the HTTPS deployment for this part of the walkthrough. The local HTTP setup below is intended for the journal, search and ordinary account workflows.


## Development guide

### Local configuration

Start from the ECE1779 repository root with Docker running and Docker Compose available. The backend service reads **`backend/.env.local`**. Place the development env file supplied for grading at that exact path. This file is ignored by Git. The checked-in `frontend/.env.example` belongs to the web client. The container instructions below supply its public API address at build time.

| Backend setting | What the local application needs |
| --- | --- |
| `JWT_SECRET_HEX`, `JWT_ISSUER`, `JWT_AUDIENCE` | Session-signing configuration. A fresh local signing key can be generated with `openssl rand -hex 32`. Use a consistent issuer and audience for the running instance. |
| `GMAIL_USER`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN` | The mail configuration is checked at API startup. Delivering a real verification email requires working Gmail OAuth credentials. |
| `GEOAPIFY_API_KEY` | Enables external place lookup. An existing saved destination uses a local database ID. |
| `SPACES_ENDPOINT`, `SPACES_REGION`, `SPACES_BUCKET`, `SPACES_ACCESS_KEY_ID`, `SPACES_SECRET_ACCESS_KEY` | Enable private image upload and retrieval. Use the development bucket and its authorized credentials for grading. |
| `DATABASE_URL`, `FRONTEND_ORIGIN`, `PORT` | The root Compose file sets these for the backend container. The database host inside that network is `postgres`. |

**Credential handoff:** [Team to confirm delivery before submission.]

### Start a local instance

With `backend/.env.local` in place, start all three services from the repository root:

```sh
docker compose up -d --build --wait
docker compose ps
curl -fsS http://localhost:4000/health
```

Open [Bonvoy locally](http://localhost:3000/) or the [administrator console](http://localhost:3000/admin). Compose builds the frontend with the local API address, binds both application ports to loopback, and keeps PostgreSQL on its internal network. For alternative ports set `FRONTEND_PORT` and `BACKEND_PORT` before building. Use `localhost` consistently because the trusted browser origin includes both hostname and port.

The first time a named volume starts, PostgreSQL initializes it. The backend waits for the database to start and runs the Prisma migrations. A new volume does not have any travelers or administrators accounts created. Registering using the mail service configured will create a traveler account. An administrator account is required in this particular local database for the administrator dashboard. In the isolated Compose test, an administrator logged in from the browser and accessed the protected user count.

For the verification, a simple text post is published and the post detail page is reloaded. The local database and backend are restarted. The health API tells if the Express server is responding. The previously posted content provides a way to independently verify that all parts including authentication, schema creation, and persistence function correctly. It is good to exercise place lookup and photo upload individually to know which provider has failed.

To complete the session, execute the following command from the same terminal session. The named database volume stays accessible for next use.

```sh
docker compose down
```

## Deployment and operations

**Advanced feature 1 — Continuous delivery.** A push to `main` results in the execution of the Deploy Bonvoy workflow. It builds both images, tags them with the Git commit SHA, pushes them to GitHub Container Registry, and updates the backend Deployment, waiting for its rollout before updating the frontend. In other words, a failed backend rollout will abort the workflow before the frontend update. The rollouts happen sequentially, and therefore a change in the backend should be compatible with the previously deployed client.

As an example of release, let us consider the gallery release. Deploy commit `ff364b0`, which is run 41, had migrations adding fields in the gallery with the cover preserved. During the local verification step, we ran the migrations on the records generated using the old schema to ensure that the cover information persisted. The deployed frontend and backend versions were verified after the release using the SHA of the run. [Run 41](https://github.com/xiangpen-1412/ECE1779H-Bonvoy/actions/runs/47236994620)

**Advanced feature 2 — Backup and recovery.** At 05:00 UTC each day, a Kubernetes CronJob runs `pg_dump` in PostgreSQL custom format. A second container uploads the dump to Spaces. The key contains the day of the week, giving the job seven rotating slots. The last successful upload for a weekday stays there until replaced. A database dump contains the post records and image references. The uploaded photos themselves reside separately in object storage.

The recovery script creates a uniquely named database and loads a downloaded dump with `pg_restore --single-transaction`. It then queries the restored migration table. A meaningful content check is to look up a known post ID in that restored database and compare its title and author with the expected values. During a separate data-cleanup operation we verified a local PostgreSQL restore and data round trip. **[Before submission: add the dated restore result for a dump produced by the scheduled job, if available.]** [Backup job](https://github.com/xiangpen-1412/ECE1779H-Bonvoy/blob/main/k8s/postgres-backup.yaml) · [Recovery script](https://github.com/xiangpen-1412/ECE1779H-Bonvoy/blob/main/scripts/restore-postgres.sh)

**Monitoring.** The admin console can read workload status, recent jobs and the database claim using a namespace-scoped Kubernetes role. Application request records provide a second view of a failure. For example, if a story loads but its photo does not, the operator can inspect the image request and storage configuration before deciding whether a rollout is involved. Backup job history and retained backup objects are also separate: a successful job from last month does not mean its weekday object still contains that month’s snapshot. **[Before submission: insert the DigitalOcean metric and alert actually configured, including threshold and observation date.]**

## AI assistance and verification

We used AI assistance during implementation, deployment troubleshooting and documentation. When registration email failed, changing the public HTTPS configuration seemed like a possible fix. We checked the outbound OAuth response first. Google rejected the refresh token before the application could send a message. Replacing the credential and verifying that Gmail accepted a test message addressed the delivery failure. We checked the public certificate and redirect separately for users opening account links. See the [AI interaction record](ai-session.md) for this investigation, the administrator login design and the limits of IP attribution behind the load balancer.

## Individual contributions

Xiangpeng Ji and Jett Lu shared the ECE1779 work approximately equally. Within that joint effort, Xiangpeng’s area of responsibility was containerization and release delivery, covering Docker Compose, Kubernetes deployment and CI/CD. Jett’s area of responsibility was persistence and operations, covering PostgreSQL storage, monitoring and backup/recovery. We worked together on integrating these pieces with the administrator platform and checking the system end to end.

## Lessons learned

The gallery release brought about a shift in our understanding of when a deployment becomes “complete.” In a rolling upgrade scenario, a reader could open an old post using the new frontend while the backend would still be processing the old record. The inclusion of the cover field and the additiveness of gallery metadata ensured a sensible outcome for all three variations of this use case. It was more revealing to test a post predating the migration rather than creating brand new posts afterward.

However, recovery presented a unique challenge. Bound volumes reveal to PostgreSQL where to locate its files after pod reboot. A timestamped dump reveals what moment in time is recoverable. A signed image URL reveals whether this particular photo is currently available for read. To a traveler, all three seem to be one narrative on a screen. However, to the operator, all three require independent verification.

## Video Demo

[Review item: add the team’s 2–5 minute narrated video URL and check access from a signed-out browser.]
