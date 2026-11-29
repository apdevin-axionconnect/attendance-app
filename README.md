# Attendance App

Clock in with location and a selfie. Built exercise by exercise from
`attendance-app-exercises (1).md`.

**Status:** Exercises 1 (setup and login) and 2 (organisations and roles) are built.

## How it fits together

```
Phone (Expo app)  --HTTPS-->  API server (Node + Express)  --SQL-->  Neon (Postgres)
   mobile/                        server/                            db/schema.sql
```

- The **phone** never talks to the database. It only knows the API's address.
- The **API server** is the only place that holds the Neon connection string.
- **Neon** enforces who can see which rows (row-level security), so a bug in
  the API cannot leak another organisation's data.

| Folder    | What it is                                                        |
| --------- | ----------------------------------------------------------------- |
| `mobile/` | React Native app (Expo SDK 58, TypeScript, Expo Router)           |
| `server/` | REST API (Express 5) and login (Better Auth)                      |
| `db/`     | `schema.sql` (12 tables, row-level security, `clock_punch`) and `migrations/` |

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

## Checks

| Command             | Where     | What it does                         |
| ------------------- | --------- | ------------------------------------ |
| `npm run typecheck` | both      | TypeScript type check                |
| `npm run lint`      | `mobile/` | ESLint                               |
| `npm test`          | `mobile/` | Unit tests for form validation       |

## Design notes

### Exercise 1: client and backend split, session tokens

**Where is the token stored?** After sign-in the server creates a row in the
`session` table and sends the session token to the phone. The phone saves it
with `expo-secure-store`, which uses the Android Keystore and iOS Keychain.
That is why closing and reopening the app keeps the user signed in. Every API
request sends the token; the server looks it up to learn who is calling.

**What happens when it expires?** A session lasts 7 days and is extended each
time it is used after a day, so active users stay signed in. Once it expires,
the server answers `401`. The app then clears the saved token
(`mobile/src/lib/api.ts`) and the route guard (`mobile/src/app/_layout.tsx`)
shows the sign-in screen. Signing out deletes the session on the server, so a
copied token stops working immediately.

**Why Neon needs our own API.** The exercise sheet assumes Supabase, which
bundles login and a data API. Neon is the database only, and a database
password must never be shipped inside a mobile app, so the small server in
`server/` sits in between. The schema keeps its row-level security: the
server runs each request as the restricted `app_user` role and tells
Postgres which user is calling (`server/src/db/pool.ts`).

### Exercise 2: multi-tenancy and role-based access

**Multi-tenancy.** Many organisations share one database. Every table row
carries an `org_id`, and row-level security policies only return rows from
organisations the caller belongs to. An admin of one organisation gets an
empty answer, not an error, when asking about another one.

**Why is the role checked in the database and not only in the app?** The app
is on the user's phone, so the user controls it: the tabs can be changed,
and the API can be called directly without the app at all. Hiding the Team
tab from staff only keeps the interface tidy. The real checks happen where
the user cannot reach them:

1. The server checks the caller's role before listing or changing members
   (`server/src/routes/members.ts`).
2. The database checks again with row-level security, so even a bug in the
   server cannot return another organisation's members.

**Joining with a code.** `join_organisation` (in
`db/migrations/002_organisation_invites.sql`) runs inside the database, so
the phone never sees the list of organisations or their codes; it can only
ask "does this code match?".

**Rules worth knowing.** Only admins change roles or remove people; managers
can view the team. Nobody can change their own role, which guarantees an
organisation always has at least one admin. A removed member cannot rejoin
with the code; an admin has to restore them.
