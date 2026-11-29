# Manual test script (two phones)

Run this before every release. It covers what automated tests cannot: GPS,
the camera, airplane mode, notifications and two people using the app at once.

**You need:** phone A (admin) and phone B (staff), both with the app installed,
and the API server running. Tick each box only when you have seen the result
yourself.

Steps marked **(build)** need a development or release build; they do not work
in Expo Go.

## 1. Accounts and roles (Exercises 1 and 2)

- [ ] A: sign up as a new user. The Welcome screen appears.
- [ ] A: close the app fully and reopen it. You are still signed in.
- [ ] A: create an organisation. The tabs appear, including Live and Manage, and Home says "Set up your first site".
- [ ] A: Manage, Team. Note the invite code.
- [ ] B: sign up, choose "Join with a code", enter a wrong code. A clear error appears.
- [ ] B: enter the right code. The tabs appear with no Live or Manage tab.
- [ ] A: Team shows B. Change B to Manager, then back to Staff.
- [ ] A third account that creates its own organisation sees only itself under Team.

## 2. Sites and geofence (Exercise 3)

- [ ] A: Manage, Sites, Add site while standing at the workplace. Use a 50 m radius.
- [ ] A: go back to Home. Your new site shows with a distance (you are assigned automatically).
- [ ] A: open the site and switch B on.
- [ ] B: pull down on Home. The site card shows a distance and an **Inside** badge.
- [ ] B: walk out of the radius. The badge changes to **Outside**.
- [ ] B: in phone settings, deny location for the app. Home explains what to do; no crash.
- [ ] B: allow location again, then switch the phone's Location off. Home shows "Location is switched off".

## 3. Clock in and out (Exercise 4)

- [ ] B: inside the site, tap Clock in and take the selfie. Today shows "Clocked in, Accepted".
- [ ] B: the only buttons now are Start break and Clock out (you cannot clock in twice).
- [ ] B: tap the shutter twice quickly on a clock-out. Only one punch appears.
- [ ] B: walk outside the radius and clock in. It is saved as **Flagged, Outside geofence**.

## 4. Offline (Exercise 5)

- [ ] B: turn on airplane mode. Clock in. It shows **Waiting to sync** and "1 punch waiting to sync".
- [ ] B: close the app fully and reopen it, still in airplane mode. Home opens (no error screen), shows you as clocked in, and the punch is still there.
- [ ] B: turn airplane mode off. Within a few seconds the punch becomes Accepted or Flagged.
- [ ] A: the member's timeline shows that punch exactly once.
- [ ] B: in airplane mode, clock out, wait 20 minutes, then go online. The punch arrives **Flagged, Synced late**.
- [ ] B: go offline, clock out, then force-close the app the moment you go back online. Reopen. Still exactly one clock-out on A's timeline.

## 5. Live view (Exercise 6)

- [ ] A: open the Live tab. The badge says **Live**.
- [ ] B: clock in. A's board changes B to **In** within a few seconds, with no refresh.
- [ ] A: tap "Review now", open the flagged punch from step 3. The selfie, distance and reason show.
- [ ] A: approve it. B pulls down on Home and sees the punch as Accepted.
- [ ] A: turn airplane mode on for 30 seconds while B clocks out, then off. The badge returns to Live and the board is correct.

## 6. Shifts and reports (Exercise 7)

- [ ] A: Manage, Shifts, add a shift covering now, and switch B on.
- [ ] A: Manage, Reports, "Update figures now". B's line shows today.
- [ ] A: Export CSV and open it in a spreadsheet app. Columns line up and names are intact.

## 7. Leave and notifications (Exercise 8) **(build)**

- [ ] B: Leave tab, request leave for tomorrow. A's phone buzzes "New leave request".
- [ ] A: tap the notification. The Leave requests screen opens.
- [ ] B: close the app fully. A approves the request. B's phone buzzes "Leave approved".
- [ ] B: tap the notification. The Leave tab opens showing Approved.
- [ ] B: sign out. A approves another request for B. B's phone does **not** buzz.

## 8. Face verification (Exercise 9)

Needs the face service running (see README).

- [ ] B: Profile, "Set up face verification". The consent text shows before the camera.
- [ ] B: agree and take the photo. Profile shows **Enrolled** with the date.
- [ ] B: clock in with your own face. It stays Accepted.
- [ ] A friend clocks in on B's account. Within a minute A sees it flagged **Face mismatch**.
- [ ] Stop the face service. B clocks out. The punch is saved normally.
- [ ] A: remove B from the team. (Database check: B has no row left in `face_enrolments`.)

## After the run

- [ ] In `server/`, run `npm run check:security`. Every line says `ok`, including "Zero duplicate punches".
