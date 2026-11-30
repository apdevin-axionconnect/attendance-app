# Attendance App

Staff clock in and out with their location and a selfie. Admins see who is in
right now, review anything suspicious, approve leave and export monthly reports.

Built exercise by exercise from `attendance-app-exercises (1).md`. All ten
exercises are implemented. The design is explained in
[docs/design.md](docs/design.md).

## How it fits together

```
Phone (Expo app)  --HTTPS-->  API server (Node + Express)  --SQL-->  Neon (Postgres)
   mobile/                        server/                            db/
                                     |
                                     +--> Face service (Python)      face-service/
```

- The **phone** never talks to the database. It only knows the API's address.
- The **API server** is the only place that holds the Neon connection string.
- **Neon** enforces who can see which rows (row-level security), so a bug in
  the API cannot leak another organisation's data.

| Folder          | What it is                                                              |
| --------------- | ----------------------------------------------------------------------- |
| `mobile/`       | React Native app (Expo SDK 58, TypeScript, Expo Router)                  |
| `server/`       | REST API (Express 5), login (Better Auth), live updates, hourly jobs     |
| `db/`           | `schema.sql` (the 12 starting tables) and `migrations/` (every change since) |
| `face-service/` | Small Python API that turns a face photo into an embedding (optional)    |
| `docs/`         | Design document and the manual two-phone test script                     |

## Setup

You need Node 22.18 or newer, a free [Neon](https://neon.com) project, and
the Expo Go app on your phone. The phone and computer must be on the same Wi-Fi.

### 1. Server

```bash
cd server
npm install
cp .env.example .env
```

Fill in `server/.env`:

- `DATABASE_URL`: Neon Console, Connect, copy the **pooled** connection string.
- `BETTER_AUTH_SECRET`: run `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
- `BETTER_AUTH_URL`: `http://<your computer's Wi-Fi IP>:3000` (find the IP with `ipconfig`).

Then create the tables and start the server. Run `npm run db:setup` again
whenever a new file appears in `db/migrations/`; it is safe to repeat.

```bash
npm run db:setup
npm run dev
```

### 2. Mobile app

```bash
cd mobile
npm install
cp .env.example .env
```

Set `EXPO_PUBLIC_API_URL` in `mobile/.env` to the same address as
`BETTER_AUTH_URL`, then:

```bash
npx expo start
```

Scan the QR code with Expo Go.

If the app says "Can't reach the server", allow Node.js through Windows
Firewall on port 3000 (private networks) and check both `.env` files use
your computer's current Wi-Fi IP.

### 3. Face service (optional, Exercise 9)

The app works without it; clock-in selfies are then simply not compared.
Needs Python 3.10 or newer.

```bash
cd face-service
python -m venv .venv
.venv\Scripts\activate            # macOS / Linux: source .venv/bin/activate
pip install -r requirements.txt
python download_models.py
cp .env.example .env              # set FACE_SERVICE_KEY to any long random text
uvicorn main:app --host 0.0.0.0 --port 8000 --env-file .env
```

In `server/.env`, set `FACE_SERVICE_URL=http://127.0.0.1:8000` and the same
`FACE_SERVICE_KEY`.

To choose the match threshold from your own photos (with the consent of the
people in them), see the instructions at the top of
`face-service/measure_threshold.py`.

## What works in Expo Go, and what needs a build

Everything works in Expo Go **except push notifications** (Exercise 8). For
those, make a development build:

```bash
cd mobile
npm install -g eas-cli
eas login
eas init                              # links the app to your Expo account
eas build --profile development --platform android
```

Android push also needs Firebase credentials: create a Firebase project, add
an Android app with the package name `com.attendance.app`, download
`google-services.json` into `mobile/`, add
`"googleServicesFile": "./google-services.json"` under `expo.android` in
`app.json`, and upload the FCM key with `eas credentials`.

## Releasing an APK (Exercise 10)

1. **Host the API on HTTPS.** Pilot users are not on your Wi-Fi, and Android
   release builds refuse plain `http://` addresses. Any Node host works: the
   start command is `npm start` in `server/`, and it needs the same variables
   as `server/.env` (with `NODE_ENV=production` and `BETTER_AUTH_URL` set to
   the public HTTPS address). `/api/health` is there for the host's health check.
2. Host the face service the same way if you use it.
3. Set `EXPO_PUBLIC_API_URL` to the public address for the build
   (`eas env:create`, or an `env` block in `eas.json`).
4. Build and share the link EAS prints:

   ```bash
   eas build --profile preview --platform android
   ```

5. Free hosts put an idle server to sleep, which also stops the hourly jobs.
   `.github/workflows/keep-alive.yml` pings the API every 10 minutes; set the
   repository variable `API_URL` to switch it on.

## Admin web page and payroll export

- **Admin page:** open `http://<server address>:3000/admin/` in a browser and
  sign in with an admin or manager account. It shows who is in and the monthly
  report, and it only reads; changes are made in the app. Open it at the same
  address the server is set up with (`BETTER_AUTH_URL`), or the sign-in is refused.
- **Payroll export:** an admin creates a key under Manage, Export keys. Another
  system then calls
  `GET /api/v1/timesheets?from=YYYY-MM-DD&to=YYYY-MM-DD` with the header
  `Authorization: Bearer <key>` and receives one line per person per closed day
  (up to 92 days per call).

`docs/truein-comparison.md` lists what is built, partly built and not built.

## Checks

| Command                  | Where     | What it does                                                    |
| ------------------------ | --------- | --------------------------------------------------------------- |
| `npm run typecheck`      | both      | TypeScript type check                                           |
| `npm run lint`           | `mobile/` | ESLint                                                          |
| `npm test`               | `mobile/` | Jest: 240 tests of the logic, phone storage, components and screens |
| `npm test`               | `server/` | Jest: 160 tests with a test database (25 without one)          |
| `npm run test:policy`    | `server/` | Runs the policy example days through the SQL roll-up on the database |
| `npm run check:security` | `server/` | Row-level security on every table, private selfies, zero duplicate punches |

### About the tests

**Mobile** tests need nothing but `npm install`. The phone's parts (camera, GPS, network) are replaced
by stand-ins, so they test the app's logic and screens, not the hardware. The phone's SQLite database is
replaced by Node's built-in SQLite, so the app's real SQL does run.

**Server** tests come in two kinds. The input-checking tests always run. The API tests call the real
application against a real Postgres database, because the most important rules (row-level security,
`clock_punch`, the roll-up) live in the database. They run only when `TEST_DATABASE_URL` is set in
`server/.env`, and skip themselves otherwise.

Use a separate Neon **branch** for `TEST_DATABASE_URL` (Neon console, Branches, create one from
`production`, and copy its pooled connection string; a branch already has all the tables). The tests
create accounts and organisations and delete exactly what they created, but a test database should still
never be the one real people use.

What the tests cannot cover is listed in [docs/manual-test-script.md](docs/manual-test-script.md), the
two-phone run. The security review and its results are in [docs/security-audit.md](docs/security-audit.md).

## Screenshots

*To add: take these on a phone and save them in `docs/screenshots/`.*

| Screen | File |
| --- | --- |
| Sign in | `docs/screenshots/sign-in.png` |
| Home with site status and clock card | `docs/screenshots/home.png` |
| Selfie capture | `docs/screenshots/capture.png` |
| Live board | `docs/screenshots/live.png` |
| Flagged punch review | `docs/screenshots/flagged.png` |
| Monthly report | `docs/screenshots/reports.png` |

## Rules worth knowing

- Only admins change roles or remove people; managers can view and run day-to-day screens.
- Nobody can change their own role, so an organisation always has an admin.
- A removed member cannot rejoin with the code; an admin restores them. Removing someone deletes their face data.
- A punch outside the geofence, with fake GPS, with a wrong phone clock, with no selfie, or that arrives more than 15 minutes late is **flagged**, never dropped. An admin decides.
- Clocking in or out needs a selfie; breaks do not.
- A manager cannot approve their own flagged punch or their own leave. An admin can, and every decision records who made it.
- Selfies are deleted after 90 days (`SELFIE_RETENTION_DAYS`). The punch itself is kept.
- A punch made with no connection is kept on the phone and sent later, exactly once.
