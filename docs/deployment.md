# Deployment

How to put the Attendance app in front of real users: the API on a public
HTTPS address, the database on Neon, and the phone app built with EAS.

**Status:** the code is prepared for deployment. It has not been deployed:
that needs a hosting account, an Expo account and decisions that are yours
(see "Before going live").

## What gets deployed

| Part | Where it runs | Needed? |
| --- | --- | --- |
| API server (`server/`) | Any host that runs a container or Node 24 | Yes |
| Database | Neon (already in use) | Yes |
| Face service (`face-service/`) | Any host that runs a container or Python 3.12 | Optional. Without it, selfies are stored but not compared. |
| Phone app (`mobile/`) | Built by EAS, installed from the link or a store | Yes |
| Admin web page | Served by the API itself at `/admin/` | Comes with the API |

## 1. The API server

### Settings

Set these as environment variables on the host. Nothing is read from a file
there, and the image contains no secrets.

| Variable | Value in production | Notes |
| --- | --- | --- |
| `NODE_ENV` | `production` | Required. Switches on the login rate limiter and stops trusting Expo Go addresses. The server refuses to start on an `https` address without it. |
| `BETTER_AUTH_URL` | The public address, for example `https://attendance.example.com` | Must be `https`, with no path and no trailing slash. |
| `BETTER_AUTH_SECRET` | A new random value | Generate one for production; do not reuse the development one. Changing it signs everyone out. |
| `DATABASE_URL` | Neon's pooled connection string | From the Neon console. Use the production branch. |
| `PORT` | Usually set by the host | Defaults to 3000. |
| `CLIENT_IP_HEADER` | Usually leave unset | Only if your host does not pass the real client address in `x-forwarded-for` (Cloudflare uses `cf-connecting-ip`). Without the right header, everyone shares one login allowance. |
| `FACE_SERVICE_URL` | Address of the face service, or empty | Empty runs without face verification. |
| `FACE_SERVICE_KEY` | The same value as on the face service | Only with the face service. |
| `FACE_MATCH_THRESHOLD` | Your measured value | Defaults to 0.363, the model's suggestion. |
| `SELFIE_RETENTION_DAYS` | `90` unless you decide otherwise | Selfies older than this are deleted. |

Generate a secret with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

### With a container (recommended)

Build from the repository root, because the server also needs the `db/` folder:

```bash
docker build -f server/Dockerfile -t attendance-api .
```

On a host that builds from your GitHub repository, point it at
`server/Dockerfile` with the repository root as the build context.

- **Start command:** the image's own (`node src/index.ts`).
- **Health check:** `GET /api/health` answers `{"status":"ok"}`.
- **Database set-up, on every release, before the new version starts:**
  `node src/db/setup.ts`. It applies any migration not yet applied and is safe
  to run again.

### Without a container

On a host that runs Node 24 directly, from `server/`:

```bash
npm ci --omit=dev
npm run db:setup
npm start
```

### What the host must allow

- **One instance only.** The rate-limit counters, the live-update channel and
  the hourly jobs all live inside the one server process. Two instances would
  double the jobs and split the live updates. Scaling out needs a shared store
  first (see `docs/design.md`, section 6).
- **WebSockets.** The live "who is in" board uses one on `/api/live`.
- **Always on, or pinged.** A host that puts idle servers to sleep also stops
  the hourly jobs. `.github/workflows/keep-alive.yml` pings the API every 10
  minutes once you add the repository variable `API_URL` on GitHub.

### Stopping and restarting

On a redeploy the host sends a stop signal. The server stops taking new
requests, closes the live-update connections (phones reconnect by
themselves), leaves requests that are still being answered to finish for up
to 10 seconds, closes its database connections and exits. Punches made
meanwhile wait in each phone's own queue.

## 2. The face service (optional)

```bash
docker build -f face-service/Dockerfile -t attendance-face .
```

| Variable | Value |
| --- | --- |
| `FACE_SERVICE_KEY` | A new random value, the same as on the API |
| `PORT` | Usually set by the host; defaults to 8000 |

Health check: `GET /health`. The image already contains the two models, so
the running service fetches nothing. It should be reachable only by the API:
if your host offers a private network between services, use it.

## 3. The phone app

These steps need your Expo account. From `mobile/`:

```bash
npm install --global eas-cli
eas login
eas init                       # links this project to your Expo account, once
```

Give each build profile the API address. It is built into the app, so a
change needs a new build:

```bash
eas env:create --environment preview    --name EXPO_PUBLIC_API_URL --value https://attendance.example.com
eas env:create --environment production --name EXPO_PUBLIC_API_URL --value https://attendance.example.com
```

Then build:

```bash
eas build --profile preview --platform android      # an APK to share by link, for the pilot
eas build --profile production --platform android   # an app bundle for the Play Store
```

Push notifications in a release build also need the Android push credentials
(`eas credentials`), which Expo walks you through.

## 4. Order of a release

1. Apply the database changes: `node src/db/setup.ts` (or `npm run db:setup`).
2. Start the new API version and wait for `/api/health`.
3. Run `npm run check:security` against the production database. Every line
   must say `ok`.
4. Only if the API changed in a way older apps cannot use: build and ship the
   app. New request fields are optional on purpose, so an older app keeps
   working, and punches queued on a phone before the update are still accepted.

To go back: redeploy the previous image. Every migration so far only adds
things, so the previous version runs against the newer database.

## Before going live

These are yours to do or decide. None can be done from the code.

- [ ] **Choose a host** for the API (and the face service, if used) and set
      the variables above.
- [ ] **Create a separate Neon branch for tests** and put its address in
      `TEST_DATABASE_URL`. Today the tests run against the live database. They
      clean up after themselves, but that must stop before real people's data
      is in it.
- [ ] **Generate fresh production secrets** (`BETTER_AUTH_SECRET`,
      `FACE_SERVICE_KEY`). Never reuse the development ones.
- [ ] **Decide on password reset and email verification.** Both are off and
      need an email service. Without reset, someone who forgets their password
      is locked out for good; without verification, anyone can register with
      someone else's address.
- [ ] **Run the manual test script** (`docs/manual-test-script.md`) on two
      real phones against the deployed API. Nothing has been run on a phone yet.
- [ ] **Measure the face threshold** on your own photos
      (`face-service/measure_threshold.py`) if you use face verification.
- [ ] **Read the open points** in `docs/security-audit.md`: what is kept and
      for how long, who can see selfies, and the features added after the audit.
- [ ] **Turn on backups** you are comfortable with in the Neon console, and
      note how far back you can restore.

## What has been checked, and what has not

Checked on a development computer:

- The server starts in production mode with no settings file, answers
  `/api/health` and serves `/admin/`.
- It stays up when the database cannot be reached, answering data requests
  with an error until the database is back.

Checked only when the CI workflow runs on GitHub (`.github/workflows/ci.yml`,
job "Container images"):

- Both container images build.
- The API container starts in production mode, answers, and stops cleanly
  within the grace period.
- The face service container starts and answers.

Not checked anywhere yet:

- A real deployment on a host, behind HTTPS and a proxy.
- A release build of the phone app.
- Push notifications in a release build.
