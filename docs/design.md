# Attendance App: Design Document

Staff clock in and out with their location and a selfie. Admins see who is in
right now, review anything suspicious, and get monthly reports.

This document explains how the system is built and why. It answers the
"design topic" question of each exercise along the way.

## 1. High-level design

```mermaid
flowchart LR
    subgraph Phone["Phone (Expo / React Native)"]
        UI[Screens]
        Repo[PunchRepository]
        Queue[(SQLite queue)]
        UI --> Repo --> Queue
    end

    subgraph Server["API server (Node + Express)"]
        Auth[Better Auth<br/>sessions]
        Routes[REST routes]
        Live[WebSocket<br/>live updates]
        Jobs[Hourly jobs]
    end

    subgraph Neon["Neon (Postgres)"]
        Tables[(Tables + row-level security)]
        Functions[clock_punch<br/>rollup_attendance]
    end

    Face["Face service<br/>(Python, OpenCV)"]
    Expo[Expo Push API]

    Repo -- HTTPS --> Routes
    UI -- WebSocket --> Live
    Routes --> Auth
    Routes -- SQL as app_user --> Tables
    Routes --> Functions
    Jobs --> Functions
    Routes -. selfie .-> Face
    Jobs --> Expo
    Routes --> Expo
    Expo -. push .-> Phone
```

**The three parts.**

| Part | Technology | Its one job |
| --- | --- | --- |
| Phone app | React Native, Expo SDK 58, TypeScript | Collect input, show results, keep working offline |
| API server | Node, Express 5, Better Auth | Know who is calling; be the only thing that talks to the database |
| Database | Neon (Postgres 18) | Store everything and make the trusted decisions |

Two smaller services sit beside them: the **face service** (turns a photo into
numbers) and the **Expo Push API** (delivers notifications).

**Why there is an API server.** The exercise sheet assumes Supabase, which
bundles login, a data API, file storage and realtime. Neon is the database
only. A database password must never be shipped inside a mobile app, so a
small server sits in between and holds it. The same server took over the other
Supabase roles:

| Supabase feature in the sheet | What we built instead |
| --- | --- |
| Auth | Better Auth library, sessions stored in our own database |
| `supabase.rpc(...)` | REST routes that call the same SQL functions |
| Storage bucket `selfies` | A `selfies` table with row-level security |
| Realtime | A WebSocket on the API server, one channel per organisation |
| Edge Function `send-push` | A function inside the server (`send-push.ts`) |
| `pg_cron` | An hourly scheduler in the server (a `pg_cron` script is provided as an option) |

## 2. The trust boundary

The most important design rule: **the phone is never trusted.** Its owner can
change the app, fake the GPS, or call the API directly. So every decision that
matters is made where the user cannot reach.

| Decision | Made by | Not by |
| --- | --- | --- |
| Who is calling | Server (session lookup) | Anything the phone claims |
| Which rows a user may see | Database (row-level security) | Screens hiding tabs |
| Distance from the site, accepted or flagged | Database (`clock_punch`) | The phone's own distance, which is for display only |
| The time of an online punch | Database (`server_time`) | The phone's clock |
| Storing a punch only once | Database (unique `client_event_id`) | The phone remembering what it sent |

**Three layers check every request**, so a mistake in one is caught by the next:

1. **Session**: `requireSession` rejects anyone not signed in.
2. **Role**: the route checks the caller's role (for example `requireManager`).
3. **Row-level security**: the server runs each request as the restricted
   database role `app_user` and tells Postgres who the user is
   (`withUserContext`). Policies then filter every query, so even a route that
   forgot to filter cannot return another organisation's rows.

*Design topic, Exercise 2: why is the role checked in the database and not only
in the app?* Because the app is in the user's hands. Hiding the Manage tab
from staff keeps the interface tidy; it protects nothing.

*Design topic, Exercise 3: why is the geofence check on the phone only for
display?* The same reason. The phone shows a live distance so the person knows
where they stand, but `clock_punch` recalculates it from the coordinates. A
unit test proves the phone's formula and the database's agree within 1 metre.

## 3. Low-level design

### 3.1 Sessions (Exercise 1)

After sign-in the server creates a `session` row and returns its token. The
phone stores it with `expo-secure-store` (Android Keystore, iOS Keychain),
which is why reopening the app keeps you signed in. A session lasts 7 days and
is extended whenever it is used after a day. When it expires the server
answers 401, the app clears the token, and the route guard shows the sign-in
screen. Signing out deletes the session on the server, so a copied token stops
working at once.

### 3.2 Multi-tenancy (Exercise 2)

Many organisations share one database. Every row carries an `org_id`, and
policies return only rows from organisations the caller belongs to. An admin
of one organisation asking about another gets "not found", never the data.

### 3.3 Punch state machine (Exercise 4)

```mermaid
stateDiagram-v2
    [*] --> Out
    Out --> In: in
    In --> OnBreak: break_start
    OnBreak --> In: break_end
    In --> Out: out
```

`punch-state.ts` holds this as a table of allowed transitions. The clock card
asks it which punches are valid and shows only those buttons, so an invalid
punch cannot even be attempted.

### 3.4 Offline queue and the repository pattern (Exercise 5)

```mermaid
classDiagram
    class PunchRepository {
        <<interface>>
        +record(draft)
        +listToday() PunchView[]
        +countPending() number
        +sync(force)
    }
    class OfflineFirstPunchRepository {
        -queue LocalPunchQueue
        -remote RemotePunchApi
        -runningSync
    }
    class LocalPunchQueue {
        +add(draft)
        +list() PendingPunch[]
        +markFailed(id, error)
        +remove(id)
        +saveTodayCache(punches)
        +readTodayCache()
    }
    class RemotePunchApi {
        +fetchToday()
        +uploadSelfie(id, uri)
        +submitPunch(draft, isOffline)
    }
    PunchRepository <|.. OfflineFirstPunchRepository
    OfflineFirstPunchRepository --> LocalPunchQueue : SQLite
    OfflineFirstPunchRepository --> RemotePunchApi : HTTPS
```

Screens talk only to `PunchRepository`. Every punch is written to the SQLite
queue first, then delivered. A punch reaches the server **exactly once**
because of two rules together:

1. The queue row is deleted only after the server confirms the punch.
2. The server ignores a `client_event_id` it has already stored.

So a punch may be *sent* twice (for example if the app is killed mid-sync) but
is only ever *stored* once. This property is called **idempotency**. Failed
attempts are retried with exponential backoff: 5 s, 10 s, 20 s, up to 10
minutes.

*Design topic: how would you detect a phone whose clock was changed?* Every
punch carries both `device_time` (the phone's clock) and `server_time`. For an
online punch the two should match, so `clock_punch` flags the punch as "device
clock mismatch" when they differ by more than 5 minutes. An offline punch
cannot be checked that way, but its time can never be in the future, and it is
marked `is_offline` so an admin can see it deserves a second look.

### 3.5 Live updates (Exercise 6)

The admin's phone loads the board with a normal request and opens a WebSocket.
When a punch in that organisation changes, the server sends a small
"punches_changed" message and the phone reloads. This is **push**: the phone
waits to be told, instead of asking every few seconds (**polling**), which
would waste battery and data and still be seconds behind.

The message carries no data on purpose. The phone always fetches the real rows
through the normal API, where all three security layers apply.

*Design topic: what happens to events missed while the admin's phone was
offline?* They are lost, and it does not matter. The messages are only a
signal. On reconnecting, the phone reloads the lists, so it is correct again
without ever replaying history.

### 3.6 Attendance policy engine (Exercise 7)

```mermaid
classDiagram
    class StatusRule {
        <<interface>>
        +status DayStatus
        +matches(facts) boolean
    }
    StatusRule <|.. LeaveRule
    StatusRule <|.. AbsentRule
    StatusRule <|.. HalfDayRule
    StatusRule <|.. LateRule
    StatusRule <|.. PresentRule
    class PolicyEngine {
        +summariseDay(input, rules) DaySummary
    }
    PolicyEngine --> StatusRule : first match wins
```

This is the **strategy pattern**: each rule is one small class behind a shared
interface, tried in order. A new status means one new class; no existing rule
changes.

The engine exists twice: in TypeScript (`mobile/src/lib/attendance-policy/`,
the readable reference with unit tests) and in SQL (`rollup_attendance`, which
fills the `attendance_days` table). Two implementations can drift apart, so
one list of example days is run through both
(`npm run test:policy` in `server/`).

`attendance_days` is a **derived table**: it can always be rebuilt from
`punches`. Reports read only this table, which keeps them fast however many
punches exist. The roll-up is an hourly **batch job** that is safe to repeat,
because it overwrites the row for a member and date rather than adding one.

*Design topic: an admin approves a flagged punch from last week. How does that
day's summary get corrected?* The review route recalculates that member's day
(and the day before, in case of an overnight shift) immediately after saving
the decision. Approving leave does the same for the leave dates.

### 3.7 Notifications (Exercise 8)

Sending to many phones is a **fan-out**: one event becomes a message per
device token. Tokens that Expo reports as dead are deleted, so the list cleans
itself.

*Design topic: how do you guarantee a reminder is sent only once?* By letting
the database decide, not timing. The job inserts a row into
`clock_out_reminders`, whose primary key is (member, work date), and sends the
notification only for rows the insert actually created. A second run, or a
second server running the same job, hits the key, inserts nothing, and sends
nothing. "Claim first, then send."

### 3.8 Face verification (Exercise 9)

```mermaid
sequenceDiagram
    participant P as Phone
    participant S as API server
    participant D as Database
    participant F as Face service
    P->>S: selfie, then punch
    S->>D: clock_punch (saved)
    S-->>P: punch saved
    Note over S,F: after the answer has been sent
    S->>F: selfie
    F-->>S: embedding (128 numbers)
    S->>D: similarity vs enrolled face, write score, flag if low
```

This is an **asynchronous pipeline**: the punch is saved and answered first,
and the face check happens afterwards. If the face service is down, clocking
in is unaffected and an hourly job scores the waiting punches later. That is
**graceful degradation**: an extra check is lost for a while; the core feature
is not.

Only the embedding is stored, never the enrolment photo. The comparison is a
**vector search** done inside Postgres by the `pgvector` extension (cosine
similarity). Enrolment needs explicit consent, the consent time is stored, and
the embedding is deleted when the person withdraws or is removed from the
organisation.

*Design topic: which is worse for this app, a false accept or a false reject?*
A **false accept** is worse. It means someone clocked in for a colleague and
nobody noticed, which is exactly the fraud the feature exists to catch. A
false reject only puts an honest punch in the admin's review queue, where a
glance at the selfie clears it. So the threshold should lean towards flagging
too much rather than too little.

## 4. Database schema

| Table | Purpose |
| --- | --- |
| `user`, `session`, `account`, `verification` | Login (managed by Better Auth). The app role has no access. |
| `organisations` | One row per tenant, with its timezone and invite code |
| `profiles` | A person's name, created by a trigger on sign-up |
| `memberships` | A person's role and status inside one organisation |
| `sites`, `site_assignments` | Work locations with a geofence, and who may clock in there |
| `shifts`, `shift_assignments` | Working hours, and who is on them over time |
| `punches` | Append-only log of every clock event: the source of truth |
| `selfies` | Private photo storage for punches |
| `attendance_days` | One summary row per member per day, derived from `punches` |
| `leave_requests` | Time-off requests and decisions |
| `push_tokens` | Device tokens for notifications |
| `face_enrolments` | One face embedding per member, with the consent time |
| `clock_out_reminders` | Which reminders were sent, so each is sent once |

The full definitions are in `db/schema.sql` and `db/migrations/`.

## 5. Trade-offs

| Choice | What we gained | What it costs |
| --- | --- | --- |
| Own API server instead of the phone talking to the database | Database password stays off the phone; one place for rules | One more thing to host and keep running |
| Selfies in a Postgres table | No second storage service to set up; same security model as everything else | The database grows with photos. Move to object storage at a few gigabytes. |
| Live updates held in one server process | No extra infrastructure | Works for one server only. Use Postgres LISTEN/NOTIFY or Redis when there are several. |
| Hourly jobs inside the API server | Works on any host, no database setting needed | Jobs stop while the server sleeps; hence the keep-alive ping |
| Session-protected selfie addresses instead of signed URLs | Simpler, and every view is checked against the viewer | Images cannot be handed to a third-party image host or CDN |
| State machine enforced on the phone only | Offline punches are never refused by the server | A modified app could send an out-of-order punch. The roll-up ignores punches that make no sense. |
| One organisation per user in the app | Simpler screens | A person in two organisations needs a switcher, which is not built |
| Offline punches arriving over 15 minutes late are flagged | A changed phone clock cannot produce an accepted, backdated punch | Honest punches from places with no signal land in the admin's review queue |
| Admins may review their own punches and leave; managers may not | A one-person business is not locked out | The owner is trusted. Every review records who made it. |
| A person can delete and re-enrol their own face at any time | Consent can be withdrawn, as it must be | Two people working together could re-enrol before swapping phones. Fix: make re-enrolment need an admin's approval, and show the admin when it happens. |
| Every day without a punch counts as absent | Simple rule, no calendar to maintain | Weekends, holidays and admins who never clock in show as absent. The `week_off` and `holiday` statuses exist in the schema but nothing sets them yet. Needs a decision on working days per organisation. |
| OpenCV SFace (128 numbers) instead of a larger model | Installs with one `pip` command, runs on a small server | Less accurate than the best models; the threshold must be measured |

## 6. Capacity: what breaks first at 10,000 users?

Assume 10,000 staff, each with 4 punches a day: **40,000 punches a day**, most
of them in the same few minutes around shift start.

| Rank | What breaks | Why | What we would change |
| --- | --- | --- | --- |
| 1 | **Live updates** | Events live in one server's memory, so a second server would not hear them | Publish through Postgres LISTEN/NOTIFY or Redis |
| 2 | **Selfie storage** | 20,000 selfies a day at 50 KB is 1 GB a day inside Postgres | Move photos to object storage; keep only the path in the table |
| 3 | **Request latency** | Each request makes several round trips to the database; slow if the server is far from it | Host the server in the database's region; cache session lookups for a few seconds |
| 4 | **The 9 a.m. spike** | Thousands of clock-ins in two minutes need database connections | Use Neon's pooled connection (already configured) and several server instances |
| 5 | **Face service** | One Python process scores a few selfies a second | Run several workers behind a queue. Punches already wait safely, so this only delays scoring. |
| 6 | **The roll-up** | It loops over every member in turn | Rewrite it as one set-based SQL statement per organisation |

What does **not** break: the `punches` table itself. 40,000 small rows a day is
about 15 million a year, which Postgres handles comfortably with the indexes
already in place, and reports never scan it.

## 7. Pilot results

*To be filled in after the pilot (Exercise 10, step 6).*

| Measure | Value |
| --- | --- |
| People who used the app | |
| Working days | |
| Total punches | |
| Flagged punches (and as a share of all) | |
| Punches synced after being offline | |
| Sync failures that needed "Sync now" | |
| Duplicate punches (`npm run check:security`) | |
| Face threshold chosen | |
| False-accept rate at that threshold | |
| False-reject rate at that threshold | |

**Top three issues from feedback, and what was changed:**

1.
2.
3.

## 8. Look and feel

All colours, spacing, corner sizes and text styles live in one file,
`mobile/src/theme/tokens.ts`. Screens never write a colour or a font size of
their own, so the look is changed in one place.

| Decision | What was chosen | Where |
| --- | --- | --- |
| Colour | Graphite, with status colours carrying meaning | `lightColors`, `darkColors` |
| Dark look | Designed, not inverted: a light main colour with dark text on it | `darkColors` |
| Following the phone | The look is chosen at start-up; on returning to the app after the phone switched, the app restarts itself | `theme/follow-phone.ts` |
| Typeface | Plus Jakarta Sans, one font file per weight | `fonts`, loaded in `app/_layout.tsx` |
| Shape | Pill-shaped buttons and fields, raised cards | `radius`, `raised` |
| Width | Content is capped at 560 points and centred, so tablets do not stretch it | `CONTENT_MAX_WIDTH` in `components/ui/screen.tsx` |
| Contrast | Text is at least 4.5:1 and the edges of fields 3:1, in both looks | `outline`, `textMuted`, `placeholder` |

Rules the components follow:

- **Nothing depends on a gesture.** Slide to clock in and swipe to approve both
  have a button a screen reader can press.
- **Nothing depends on an animation.** Content is readable from the first
  frame; only position animates, and "reduce motion" switches that off.
- **Controls grow with the text.** Buttons and tracks use a minimum height, and
  rows wrap, so large system text does not clip.
- **The app only claims what it knows.** A punch that has not reached the
  server is "saved on this phone", not "accepted".

`docs/truein-comparison.md` compares the feature set with Truein and lists what
is not built.
