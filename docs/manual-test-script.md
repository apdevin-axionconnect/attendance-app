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

- [ ] B: tap (do not slide) the "Slide to clock in" control. Nothing happens. Slide it halfway and let go. It springs back and nothing happens.
- [ ] B: inside the site, slide it all the way. The camera shows an oval guide. Take the selfie.
- [ ] B: a tick appears with the time, and the phone gives one short vibration. Tap Done. Today shows "Clocked in, Accepted" on the timeline.
- [ ] B: the only controls now are Start break and Slide to clock out (you cannot clock in twice).
- [ ] B: the "This week" card's bar for today grows after a minute of being clocked in.
- [ ] B: tap "See my month". The calendar shows earlier days coloured by how they went; today has no colour yet.
- [ ] B: once A has put B on a shift (section 6), Home shows the shift's name and hours under the organisation.
- [ ] B: tap the shutter twice quickly on a clock-out. Only one punch appears.
- [ ] B: walk outside the radius and clock in. It is saved as **Flagged, Outside geofence**.

## 4. Offline (Exercise 5)

- [ ] B: turn on airplane mode. Clock in. The success screen says "Saved on this phone", not "Accepted". Home shows **Waiting to sync** and "1 punch waiting to sync".
- [ ] B: close the app fully and reopen it, still in airplane mode. Home opens (no error screen), shows you as clocked in, and the punch is still there.
- [ ] B: turn airplane mode off. Within a few seconds the punch becomes Accepted or Flagged.
- [ ] A: the member's timeline shows that punch exactly once.
- [ ] B: in airplane mode, clock out, wait 20 minutes, then go online. The punch arrives **Flagged, Synced late**.
- [ ] B: go offline, clock out, then force-close the app the moment you go back online. Reopen. Still exactly one clock-out on A's timeline.

## 5. Live view (Exercise 6)

- [ ] A: open the Live tab. The badge says **Live**.
- [ ] B: clock in. On A's board the **In** tab's count goes up within a few seconds, with no refresh, and B is listed under it.
- [ ] A: tap the other tabs (On break, Out, Not arrived). Each lists only that group; an empty group says so.
- [ ] A: tap "Review now", open the flagged punch from step 3. The selfie, distance and reason show.
- [ ] A: swipe the punch left. A sheet slides up asking to confirm. Tap "Keep for now". The punch is still there.
- [ ] A: swipe the punch right to approve it (or tap Approve). B pulls down on Home and sees the punch as Accepted.
- [ ] A: turn airplane mode on for 30 seconds while B clocks out, then off. The badge returns to Live and the board is correct.

## 6. Shifts and reports (Exercise 7)

- [ ] A: Manage, Shifts, add a shift covering now, and switch B on.
- [ ] A: Manage, Reports, "Update figures now". B's bar and the counts under it include today.
- [ ] A: Export CSV and open it in a spreadsheet app. Columns line up and names are intact.

## 7. Leave and notifications (Exercise 8) **(build)**

- [ ] B: Leave tab. On the calendar, tap tomorrow, then the day after. Both light up and yesterday cannot be tapped.
- [ ] B: request the leave. A's phone buzzes "New leave request". The calendar goes back to a single day, ready for a new request.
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

## 9. Look and feel

None of this can be checked by the automated tests; it needs a real phone.

- [ ] Text everywhere is in Plus Jakarta Sans (rounder than the phone's own font), including bold headings on Android.
- [ ] The floating tab bar sits above the home indicator, the last card on each tab scrolls clear of it, and it hides while the keyboard is open.
- [ ] Sign-in: the dark band reaches the top edge of the screen and the clock and battery icons on it are readable.
- [ ] B: on "Join with a code", paste a full code. All eight boxes fill.
- [ ] A: Team, tap a member, "Remove from organisation". The same sheet asks to confirm. "Keep" goes back.
- [ ] Switch the phone to dark mode and return to the app. It restarts in the dark look: buttons are light grey with dark text, and nothing is unreadable. Check Home, Leave, Live and Reports.
- [ ] Switch back to light mode and return. It restarts in the light look.
- [ ] Leave the app and come back without changing the setting. It does **not** restart.
- [ ] Set the phone's text size to its largest. On Home, Flagged punches and Reports nothing is cut off, and buttons that no longer fit side by side stack.
- [ ] As an admin on the smallest phone you have, all five tab icons sit inside the bar.
- [ ] Turn on "Reduce motion" in the phone's accessibility settings and reopen the app. Cards appear without springing.
- [ ] With a screen reader on (TalkBack or VoiceOver), "Clock in" is announced as a button and double-tapping it opens the camera.
## 10. Features added from the Truein comparison

- [ ] B: Home, "Missed a punch?". Ask for a clock-out yesterday at 18:00 with a reason. It appears under "Your requests" as waiting.
- [ ] A: Manage, Correction requests. Approve it. B's request shows Approved, and A's report for that day now counts it.
- [ ] A manager asks for a correction for themselves and tries to approve it. The app refuses and says to ask an admin.
- [ ] A: Live tab. With two sites, chips for each site appear; choosing one lists only the people assigned there.
- [ ] A: Reports, Week. The heading shows Monday to Sunday, the arrows move one week, and Export CSV names the file with both dates.
- [ ] A: Manage, Attendance rules. Change the half-day share to 75 and save. Leave and come back: 75 is still there.
- [ ] A (admin only): Manage, Export keys. Create a key; it is shown once. From a computer, call `/api/v1/timesheets?from=...&to=...` with `Authorization: Bearer <key>`: days come back. Switch the key off: the same call is refused.
- [ ] B: sign in on a second phone and clock in. The punch is saved but flagged "Different phone".
- [ ] A: Team, tap B, "Reset phone". B's next clock-in from the second phone is accepted.
- [ ] A: Manage, Contractors. Add one with a limit of 1, switch B on, then try to switch a second person on: the limit message appears.
- [ ] A: Reports. Choose the contractor: only B is listed, with "From <contractor>" under the name.
- [ ] A: Shifts, open a shift, "Put everyone on this shift". Everyone's switch is on.
- [ ] On a computer on the same network, open `http://<server address>:3000/admin/`. Sign in as A: the board and the monthly report show. Sign in as B: the page says it is for admins and managers.

## After the run

- [ ] In `server/`, run `npm run check:security`. Every line says `ok`, including "Zero duplicate punches".
