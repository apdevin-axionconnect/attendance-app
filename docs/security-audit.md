# Security Audit

**Date:** 30 November 2026
**Scope:** the API server, the database schema and functions, the face service, and the mobile app.

## How it was done

1. **Independent code review.** A reviewer who had not written the code read every route, the SQL and the
   mobile client, and was asked for concrete attack scenarios rather than general advice.
2. **Tests for the fixes.** Each finding that could be exercised has an automated test stating the
   behaviour now required, named under each finding below. They were written together with the fixes
   and pass now; they were not run against the unfixed code. They run with `npm test` in `server/` and
   `mobile/`.
3. **Automated checks.** `npm run check:security` (database permissions), `npm audit` on both JavaScript
   projects, and a scan of the whole Git history for secrets.

Nothing here replaces a penetration test of the deployed system. Hosting, TLS and the phone's operating
system were out of scope.

## Summary

| # | Finding | Severity | Status |
| --- | --- | --- | --- |
| 1 | A clock-in could skip the face check by sending no selfie, or a file that is not an image | High | **Fixed** |
| 2 | An offline punch could be backdated by changing the phone's clock | High | **Fixed** (15-minute window remains) |
| 3 | Managers could approve their own flagged punches and their own leave; reviews left no record | Medium | **Fixed** |
| 4 | No limit on how fast or how much one account could send | Medium | **Fixed** |
| 5 | The invite code never changed, so a removed person could re-join with a second account | Medium | **Partly fixed** |
| 6 | Selfies were kept for ever | Medium | **Partly fixed** |
| 7 | One unreadable selfie stalled the face-check retry queue for everyone | Medium | **Fixed** |
| 8 | Push tokens: any text accepted, unlimited per user, one bad batch stopped the rest | Low | **Fixed** |
| 9 | A client dropping mid-handshake could crash the live-updates server | Low | **Fixed** |
| 10 | Login hardening depends on running in production mode; no email verification or password reset | Medium | **Partly fixed** |
| 11 | An admin could demote themselves by writing their own id in capitals | Low | **Fixed** |
| 12 | Malformed input produced "500 server error" instead of a clear rejection | Low | **Fixed** |
| 13 | Face service: oversized images, blocking requests, open documentation page | Low | **Fixed** |
| 14 | Database permissions were broader than the API needed | Low | **Partly fixed** |
| 15 | Mobile: a link could open the selfie screen for any punch type; exported report left on the phone | Low | **Fixed** |
| 16 | Dependencies and secrets | Info | **Checked** |

## Findings in detail

### 1. Skipping the face check (High, fixed)

**Problem.** The face check ran only when a selfie had been uploaded. Calling the API directly with no
selfie stored an accepted punch that no admin was shown. A file of random bytes was accepted as a
"selfie" and then never scored, leaving that punch accepted for ever.

**Fix.**
- `clock_punch` flags any clock-in or clock-out without a selfie as "no selfie".
- The upload checks the file really is a JPEG (its first bytes), not just what the sender claims.
- When the face service cannot read a file, the punch is flagged "unreadable selfie" instead of being
  left waiting.

**Tests.** `punches.test.ts`: "a clock-in with no selfie is flagged", "an upload that is not a JPEG is
refused". `face-check.test.ts`: "a selfie file that cannot be read as an image is flagged".

**Still open.** A person can delete their face enrolment, clock in, and enrol again; punches made while
not enrolled are not scored. Closing this needs a decision: make enrolment mandatory per organisation, or
show enrolment changes to admins. There is also no liveness check (a photo of a photo passes).

### 2. Backdating an offline punch (High, fixed)

**Problem.** For an offline punch the system trusts the phone's time. Setting the phone's clock back two
hours, clocking in in airplane mode, then reconnecting produced an accepted, on-time punch.

**Fix.**
- An offline punch that reaches the server more than 15 minutes after the time it claims is flagged
  "synced late" for an admin to review. The review screen shows both times.
- The time sent by the phone is parsed and bounded by the server (not older than 30 days, not in the
  future), so special values the database would accept cannot be used.

**Tests.** `punches.test.ts`: "an offline punch claiming a time two hours ago is flagged", "a punch time
that is not a real time, or is absurdly old, is rejected".

**Still open.** Up to 15 minutes can still be gained this way. The location is also what the phone
reports; the "mock location" flag catches common fake-GPS apps, not a modified phone.

### 3. Approving your own punch or leave (Medium, fixed)

**Fix.** A manager can no longer review their own flagged punch or decide their own leave request. An
admin still can, because a small organisation may have nobody above them, but every review now records
who decided and when (`reviewed_by`, `reviewed_at`, and `decided_by` for leave).

**Tests.** `review-and-reports.test.ts`: "a manager cannot approve their own flagged punch", "the review
is recorded". `leave-and-push.test.ts`: "a manager cannot approve their own leave".

### 4. No rate limits (Medium, fixed)

**Fix.** Limits are counted per signed-in user (`server/src/middleware/rate-limit.ts`): joining with a
code (10 per 10 minutes), creating organisations (5 a day), selfie uploads (40 an hour), face enrolment
(5 an hour), report refresh (6 an hour) and leave requests (10 an hour).

**Test.** `hardening.test.ts`: "guessing invite codes is cut off after ten tries".

**Still open.** The counters live in one server's memory. With several servers they need a shared store.

### 5. The invite code (Medium, partly fixed)

**Fix.** Admins can replace the invite code (Manage, Team, "Replace with a new code"); the old one stops
working at once. Guessing codes is rate limited (finding 4).

**Test.** `organisations.test.ts`: "only an admin can replace the invite code, and the old code then
stops working".

**Still open.** Anyone with the current code joins immediately as staff. They cannot clock in until an
admin assigns them a site, but they do appear in the team list. Making joins wait for approval is a
product decision.

### 6. Keeping personal data (Medium, partly fixed)

**Fix.** A background job deletes selfies older than `SELFIE_RETENTION_DAYS` (90 by default). The punch
keeps its time, place and face score.

**Test.** `punches.test.ts`: "selfies older than the retention period are deleted, and the punch is kept".

**Still open.** GPS coordinates of punches are kept indefinitely, and there is no "delete my account"
function. Both need a retention policy from the organisation's owner.

### 7 to 9, 11 to 13, 15 (fixed)

| # | Fix | Test |
| --- | --- | --- |
| 7 | Unreadable selfies are flagged, so they no longer block the retry queue | `face-check.test.ts` |
| 8 | Push tokens must look like Expo tokens; five per user at most; batches fail independently | `leave-and-push.test.ts` |
| 9 | The live-updates handshake handles a dropped connection and refuses large incoming messages | not tested (who may listen is tested in `live-updates.test.ts`) |
| 11 | The "cannot change yourself" rule is enforced in the database comparison, not by comparing text | `organisations.test.ts` |
| 12 | Bad JSON gives 400, an oversized upload 413, an impossible date 400 | `hardening.test.ts`, `read-body.test.ts` |
| 13 | The face service refuses images over 40 million pixels, runs the model off the main thread, has no public documentation page; its dependencies are pinned and model files are checked against a fingerprint | checked by hand |
| 15 | The selfie screen checks what a link asks for against the person's current state; the exported report is deleted after sharing | `capture-screen.test.tsx` |

### 10. Login configuration (Medium, partly fixed)

**Fix.** The server refuses to start with an `https` address unless `NODE_ENV` is `production`, because
only production mode switches on the login rate limiter and stops trusting Expo Go addresses.

**Still open, needs your decision.**
- **Email verification and password reset** are off. Both need an email-sending service. Until then,
  anyone can register with someone else's email address, and a forgotten password cannot be recovered.
- **Behind a proxy**, the login rate limiter must be told which header carries the real client address.
  That depends on the hosting provider.

### 14. Database permissions (Low, partly fixed)

**Fix.** The app's database role can now update only the review columns of a punch and only the role and
status of a membership. Previously it could, in principle, rewrite a punch's time or place.

**Test.** `punches.test.ts`: "an admin's database role can set a review result but cannot rewrite a
punch's time or place".

**Still open.** The row-level security policies treat managers and admins alike; the difference between
them is enforced by the API only.

### 16. Dependencies and secrets (checked)

- **Server:** `npm audit` reports no known vulnerabilities in production dependencies.
- **Mobile:** one moderate advisory (`minimatch`), reached only through build and test tooling, not the
  app that ships. The offered fix is a downgrade of Expo and should not be taken.
- **Face service:** versions are now pinned in `requirements.txt`.
- **Secrets:** a scan of the entire Git history found no database password, session secret or service
  key. The three `.env` files are ignored by Git.

## What was checked and found sound

- **Tenant isolation.** Every route takes the organisation from the caller's own membership; a request
  for another organisation's data answers "not found". The test suite tries this on members, sites,
  shifts, punches, selfies, reports, leave and the live-updates channel.
- **SQL injection.** Every query uses parameters; nothing a user sends is pasted into SQL text.
- **Sessions.** Looked up in the database on every request, so signing out revokes access at once. The
  token is kept in the phone's secure storage.
- **`clock_punch`.** It works out distance, status and server time itself and stores each punch once.
- **Selfie access.** Decided by row-level security: the owner and their admins only.
- **Error messages.** The server never sends database or internal details to the phone.
- **Every route that needs a session** refuses a request without one (37 routes, checked individually).

## Not covered

- The app has not been run on a physical phone, so nothing device-specific has been tested.
- Hosting, TLS certificates, backups and the Neon account's own access controls.
- Denial of service at the network level.

## Features added after the audit

**Date:** 30 November 2026. These were built after the review above and have
not had an independent security review of their own. Each was written with the
audit's findings in mind; the controls and the tests that hold them are listed
so a reviewer knows where to start.

| Feature | What could go wrong | Control | Test |
| --- | --- | --- | --- |
| Correction requests | A punch invented without approval; a manager approving their own | The app's database role cannot update a request. Only `decide_correction` can, and it checks who is asking. The punch it adds is marked "manual correction" with the approver. | `corrections.test.ts` |
| Timesheet export keys | A leaked key; reading another organisation | Only a SHA-256 fingerprint is stored and the key is shown once. A key is read-only, tied to one organisation, limited to 92 days per call and 60 calls a minute, and can be switched off. Only admins manage keys. | `export.test.ts` |
| Attendance rules | A manager quietly changing how days are judged | Only an admin can change them; values are range-checked in the route and by database constraints. | `rules.test.ts` |
| One phone per person | Clocking in for a friend on a shared login | The first phone is remembered; a punch from another is flagged. Reset is for admins and managers only. | `device.test.ts` |
| Contractors | Passing the headcount limit; reaching into another organisation | Who a member comes from is changed only through `set_member_contractor`, which locks the contractor while it counts. | `contractors.test.ts` |
| Site and contractor filters | An id from another organisation | Every query still starts from the caller's own organisation, so a foreign id matches nobody. Ids are shape-checked before they reach the database. | `review-and-reports.test.ts`, `read-body.test.ts` |
| Admin web page | Script injection; the page shown inside another site | Served from the API's own address with a content security policy that allows only its own script file and forbids framing. Everything is written to the page as text. It only reads. | `web-page.test.ts` |

**Checked after the admin page was added**

- Signing in from the server's own address gives a session the API accepts, and
  the session cookie is `HttpOnly` with `SameSite=Lax` (`admin-page-sign-in.test.ts`).
- A request from another website that carries a cookie is refused with 403.
  This is checked by `npm run check:security`, because the sign-in library
  switches that check off when `NODE_ENV` is `test`. It was confirmed in both
  development and production mode.
- The server sends no header that lets another site call it, so a browser
  blocks such a request before it is sent (`admin-page-sign-in.test.ts`).
- Names in the admin page's CSV download that start like a spreadsheet formula
  are neutralised, as in the app's own export.

**Still open, new with these features**

- **The device id is not proof of a device.** It is a random value the app
  stores; a modified app could send someone else's. It raises the effort to
  share a login, no more. On Android it is also lost on reinstall, which flags
  the next punch until an admin resets the phone.
- **An export key gives every member's hours for the organisation.** There is
  no way yet to limit a key to one site or to hide names.
- **The admin page uses the app's session cookie.** It is only as safe as the
  address it is served on. Until the server is behind HTTPS, use it on a
  trusted network only.
- **A correction can be approved for any time in the last 30 days.** Nothing
  checks it against the person's other punches; that judgement is the
  approver's.
- **Migrations 008 to 012 were applied directly to the live database.** There
  is still no separate test database (`TEST_DATABASE_URL` points at the live
  one). Each migration only adds things, and the tests clean up after
  themselves, but a test branch is the first thing to set up before more work.
