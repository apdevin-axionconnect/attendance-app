# Attendance App: 10 Build Exercises

Stack: React Native + Expo (TypeScript) · Supabase (Postgres, Auth, Storage, Realtime)
Starting point: `schema.sql` (12 tables, row-level security, `clock_punch` function)

## How to use this

- Work in order. Every exercise builds on the one before.
- An exercise is done only when every "Done when" box passes on a real phone.
- Commit to Git at the end of each exercise.
- Exercises 1 to 7 give a complete, usable app. Exercises 8 to 10 add depth for HLD and LLD.

## Progress

- [ ] 1. Setup and login
- [ ] 2. Organisations and roles
- [ ] 3. Sites and geofence
- [ ] 4. Clock in and out
- [ ] 5. Offline queue and sync
- [ ] 6. Admin live view
- [ ] 7. Shifts, roll-up and reports
- [ ] 8. Leave and push notifications
- [ ] 9. Face verification
- [ ] 10. Ship it

---

## Exercise 1: Setup and login

**Goal:** the app runs on your phone, and a user can sign up, sign in and stay signed in.

**Build**
1. Create the app with `npx create-expo-app@latest` (TypeScript, Expo Router).
2. Create a Supabase project and run `schema.sql` in the SQL editor.
3. Install `@supabase/supabase-js`. Make one client file. Put the project URL and publishable key (the "anon" key in older projects) in `.env`.
4. Build sign-up (name, email, password), sign-in and sign-out. Send the name as `options.data.full_name` so the sign-up trigger fills `profiles`.
5. Store the session on the device and add a route guard: signed out goes to auth screens, signed in goes to home.
6. Switch off email confirmation in the Auth settings while developing.

**Done when**
- [ ] The app opens on your phone through Expo Go.
- [ ] Sign-up creates a `profiles` row with the right name.
- [ ] Closing and reopening the app keeps you signed in.
- [ ] The secret (service-role) key appears nowhere in the repo.

**Design topic:** client and backend split, session tokens. Write down where the token is stored and what happens when it expires.

---

## Exercise 2: Organisations and roles

**Goal:** an admin creates an organisation, staff join with a code, and each role sees different screens.

**Build**
1. "Create organisation" screen that calls `supabase.rpc('create_organisation', { p_name })`.
2. Your first schema change: add `invite_code text unique` to `organisations`, and write a `join_organisation(p_code)` function that adds the caller as staff. Model it on `create_organisation`.
3. "Join with code" screen for staff. Admin screen showing the code and the member list.
4. After login, load the user's membership and keep the role in app state. Show admin tabs or staff tabs.
5. Let an admin change a member's role or mark them removed.

**Done when**
- [ ] One admin account and one staff account that joined by code.
- [ ] Staff cannot see admin tabs.
- [ ] A wrong code shows a clear error.
- [ ] An account in a second organisation sees none of the first one's members.

**Design topic:** multi-tenancy, role-based access. Why is the role checked in the database and not only in the app?

---

## Exercise 3: Sites and geofence

**Goal:** an admin sets a site with a radius, and staff see their live distance and whether they are inside.

**Build**
1. "Add site" screen: use the current GPS position (`expo-location`) as the centre, plus a name and a radius from 20 to 5000 m.
2. Assign staff to sites (`site_assignments`).
3. Staff home screen: assigned site, live distance, and an Inside or Outside badge.
4. Write the haversine distance function in TypeScript and compare it with the SQL `distance_m`.
5. Handle "permission denied" and "GPS off" with clear screens. Show a "weak signal" note when accuracy is poor.

**Done when**
- [ ] Walking out of the radius flips the badge to Outside.
- [ ] Your TypeScript distance and `distance_m` agree within 1 m for the same points.
- [ ] Denying location permission shows a helpful screen, not a crash.

**Design topic:** geofencing. Why is the check on the phone only for display, while the server makes the real decision?

---

## Exercise 4: Clock in and out

**Goal:** staff clock in with a selfie, and the server decides whether it is accepted or flagged.

**Build**
1. Create a private storage bucket `selfies` with paths like `org_id/membership_id/client_event_id.jpg`. Add policies: staff upload to their own folder, admins read their organisation's.
2. Clock-in flow: take a front-camera selfie (`expo-camera`), compress it, generate a `client_event_id` (UUID), read GPS (including the mocked flag on Android), upload the selfie, then call `clock_punch`.
3. Write a punch state machine in TypeScript: Out → In → On break → In → Out. The screen offers only the valid next action.
4. "Today" screen: the day's punches with status, and the reason on flagged ones.

**Done when**
- [ ] Clocking in inside the site is accepted. From outside it is flagged "outside geofence".
- [ ] A double tap creates one punch, not two.
- [ ] You cannot clock out before clocking in.
- [ ] A direct insert into `punches` from the app fails.

**Design topic:** state machine (LLD), trusted server boundary. Draw the state diagram.

---

## Exercise 5: Offline queue and sync

**Goal:** clock-ins made with no network are kept on the phone and reach the server exactly once.

**Build**
1. Local SQLite table `pending_punches` (`expo-sqlite`): `client_event_id`, payload, selfie file path, attempts, last error, created time.
2. Change the flow: always write to the local queue first. A sync worker then uploads the selfie, calls `clock_punch` with `p_is_offline`, and deletes the local row on success.
3. Retry with exponential backoff. Run sync on app start, when the network returns, and from a "Sync now" button.
4. Show a pending count and a "Waiting to sync" label on queued punches.
5. Put a `PunchRepository` interface in front of the local and remote code, so screens never call Supabase directly.

**Done when**
- [ ] Airplane mode: clock in, close the app, reopen, turn the network on. The punch appears on the server once.
- [ ] Killing the app mid-sync still leaves exactly one punch on the server.
- [ ] `device_time` holds the original time, `server_time` the sync time, and `is_offline` is true.

**Design topic:** offline-first, idempotency, repository pattern. How would you detect a phone whose clock was changed?

---

## Exercise 6: Admin live view

**Goal:** an admin sees who is in right now, updated live, and approves or rejects flagged clock-ins.

**Build**
1. Turn on realtime for the table: `alter publication supabase_realtime add table punches;`
2. "Who is in" board: latest punch per member today, shown as In, On break, Out or Not arrived. Load with a query, then subscribe to changes.
3. Flagged queue: selfie (signed URL with a short expiry), distance, reason, and Approve and Reject buttons.
4. Member detail screen with the day's timeline.
5. Unsubscribe when leaving the screen. On reconnect, resubscribe and refetch.

**Done when**
- [ ] Staff clock in on phone A, and the board on phone B updates within a few seconds with no refresh.
- [ ] Approving a flagged punch changes its status for the staff member too.
- [ ] A staff account cannot open another person's selfie.
- [ ] An admin of a second organisation receives no events from the first.

**Design topic:** publish and subscribe, push versus polling. What happens to events missed while the admin's phone was offline?

---

## Exercise 7: Shifts, roll-up and reports

**Goal:** every day is summarised per person, and the admin gets a monthly report with CSV export.

**Build**
1. Admin screens to create shifts (start, end, grace minutes) and assign staff.
2. Policy engine in TypeScript as pure functions with unit tests: a day's punches plus a shift give worked minutes, late, half-day and overtime. One rule per class behind a shared interface.
3. Port it to SQL as `rollup_attendance(p_date)`, which upserts `attendance_days` for every active member.
4. Schedule it nightly with `pg_cron`. Cron runs in UTC, so use `organisations.timezone`.
5. Monthly report screen (present, late, absent, hours per member) and CSV export through the share sheet.

**Done when**
- [ ] Unit tests cover: on time, late beyond grace, missing clock-out, overnight shift, two in and out pairs in one day.
- [ ] Running the roll-up twice for one date gives the same rows.
- [ ] The CSV opens correctly in a spreadsheet app.
- [ ] Reports read only `attendance_days`, never raw punches.

**Design topic:** batch jobs, derived tables, strategy pattern. An admin approves a flagged punch from last week: how does that day's summary get corrected?

---

## Exercise 8: Leave and push notifications

**Goal:** staff request leave, admins decide, and the right people get a push notification.

**Build**
1. Move from Expo Go to a development build (EAS Build). Push notifications do not work in Expo Go. Set up Firebase (FCM) credentials for Android.
2. Save the push token to `push_tokens` on login and delete it on logout.
3. Leave screens: request form and history for staff, pending list with approve and reject for admins.
4. Edge Function `send-push`: takes user ids and a message, reads tokens with the service role, calls the Expo Push API, and removes tokens reported as invalid.
5. Send a push when leave is requested (to admins) and when it is decided (to the staff member).
6. Scheduled reminder for people who clocked in but have not clocked out some hours after shift end.
7. Update the roll-up so approved leave days are marked `leave`.

**Done when**
- [ ] Approving leave on phone B buzzes phone A while its app is closed.
- [ ] Tapping the notification opens the right screen.
- [ ] Logging out stops notifications to that phone.
- [ ] The missed clock-out reminder arrives once, not on every run of the job.

**Design topic:** notification fan-out, retries, deduplication. How do you guarantee a reminder is sent only once?

---

## Exercise 9: Face verification

**Goal:** the clock-in selfie is compared with the enrolled face, and mismatches are flagged. This is the hardest exercise.

**Build**
1. Consent screen, then an enrolment selfie. Store the consent time.
2. Face service: a small Python API with an open-source face embedding model and one `/embed` endpoint. Its output size must match the `vector(512)` column, or change the column.
3. Enrolment: save only the embedding to `face_enrolments` and delete the enrolment photo.
4. Verification, run after the punch is saved: fetch the selfie, embed it, compute cosine similarity with the member's active embedding, and write `face_score`. Below the threshold, flag the punch as "face mismatch".
5. Choose the threshold from data: collect 20 genuine and 20 impostor pairs from friends who agree, then measure false accepts and false rejects.
6. Stretch: a liveness check (blink or head turn) to block a photo of a photo.

**Done when**
- [ ] Your own selfie passes, and a friend's selfie on your account is flagged.
- [ ] Clock-in still works when the face service is down. The punch is saved and scored later.
- [ ] Removing a member deletes their embedding.
- [ ] You can state your false-accept and false-reject rates.

**Design topic:** async pipeline, vector search, graceful degradation. Which is worse for this app, a false accept or a false reject?

---

## Exercise 10: Ship it

**Goal:** real people use the APK for a week, and you can defend the design.

**Build**
1. Hardening: loading, empty and error states on every screen, form validation, an app-wide error boundary.
2. Tests: unit tests for the policy engine and state machine, plus a manual test script run on two phones.
3. Security pass: run the Supabase security advisor, confirm row-level security on every table, confirm the selfie bucket is private.
4. Add a scheduled ping from outside (for example a free GitHub Actions cron) so the free Supabase project is not paused for inactivity.
5. Build a release APK with EAS (`"buildType": "apk"`) and share the link.
6. Pilot: five or more people use it for five working days. Collect feedback and fix the top three issues.
7. Write the design doc: HLD diagram, LLD class diagrams, schema, trade-offs, and pilot numbers (users, punches, flagged rate, sync failures).

**Done when**
- [ ] Five or more people have real punches in the database across five days.
- [ ] Zero duplicate punches, and you can show the query that proves it.
- [ ] The README has setup steps and screenshots.
- [ ] The design doc answers: what breaks first at 10,000 users, and what would you change?

**Design topic:** testing, release, monitoring, capacity estimates.
