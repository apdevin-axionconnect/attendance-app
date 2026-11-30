# Comparison with Truein

**Date:** 30 November 2026

Truein is a commercial time-and-attendance product for contract and multi-site
workforces. This page lists what its public website says it does, next to what
this app does today, so the gaps are plain.

**Source:** three pages of truein.com read on 30 November 2026
(`/time-and-attendance-system`, `/mobile-based-attendance-system`,
`/contract-workers-attendance`). Only features named on those pages are
compared. Truein's product itself was not used, so how well each feature works
there is not judged.

## Feature by feature

| Truein feature | This app | Notes |
| --- | --- | --- |
| Selfie clock-in with face recognition | **Yes** | A selfie is taken at clock-in and compared with the enrolled face. |
| Block the punch at once on a face mismatch | **Partly** | The punch is saved, then flagged for an admin within about a minute. It is not refused on the spot. |
| GPS geofencing, clock in only at approved sites | **Yes** | Outside the area the punch is still saved but flagged, by design. |
| Multiple sites | **Yes** | People are assigned to sites; the nearest is used. |
| Offline attendance with later sync | **Yes** | Saved on the phone, sent once, flagged if it arrives late. |
| Multiple in/out and break tracking | **Yes** | Breaks are left out of worked time. |
| Shifts with grace periods | **Yes** | One shift per person at a time. |
| Shift rosters, rotations, bulk assignment | No | |
| Overtime, late and half-day rules | **Partly** | Late, half day, absent and overtime are worked out. The rules are fixed, not the "70+ configurable policies" Truein describes. |
| Automated timesheet and payroll-ready reports | **Partly** | Monthly report with CSV export. No daily or weekly export. |
| Payroll and HRMS integration | No | CSV only. |
| Leave management with approval | **Yes** | |
| Staff self-service: see my attendance | **Yes, added today** | "My attendance" month view, weekly hours on Home. |
| Staff self-service: see my shift | **Yes, added today** | Shown under the person's name on Home. |
| Staff self-service: ask to correct a missed punch (regularisation) | No | The largest gap for daily use. See below. |
| Real-time dashboard across sites | **Partly** | Live "who is in" board for the whole organisation. No per-site view. |
| Review of flagged entries | **Yes** | With selfie, distance, reason, and who decided. |
| Anomaly detection (impossible travel, overtime spikes) | **Partly** | Flags fake GPS, outside the area, no selfie, clock mismatch, late sync and face mismatch. No travel or overtime patterns. |
| Kiosk mode: one shared tablet at the gate | No | Needs recognising a face among everyone, not checking one person's. |
| Restrict clock-in to approved devices | No | |
| Contractor agencies, headcount limits, contractor-wise reports | No | |
| Bulk onboarding from a spreadsheet | No | People join with an invite code. |
| Government ID and document expiry capture | No | |
| Face mask screening | No | |
| Web dashboard for admins | No | The admin screens are in the phone app. |
| Push notifications | **Yes** | Leave decisions and clock-out reminders. |

## Built from this comparison

Two self-service gaps were closed because they needed no change to the
database:

- **My attendance** (`mobile/src/app/(app)/my-attendance.tsx`,
  `GET /api/attendance/month`): a month calendar coloured by how each day went,
  with totals and hours.
- **My shift** (`GET /api/my-shift`): the person's shift name and hours on Home.

## Not built, and why

None of these is built. The first three are small; the first needs a new
database table, which means a change to the live database that should be agreed
first, and the other two need none and are simply not done yet. The rest are
projects of their own.

| Gap | What it needs | Rough size |
| --- | --- | --- |
| Attendance correction requests | One new table, two routes, a request screen and an approval screen | Small: about a day |
| Per-site live board and report | A site filter on two existing routes and screens | Small |
| Weekly and date-range export | One route and a date picker on Reports | Small |
| Refuse a punch on face mismatch | Checking the face before saving. Fails closed when the face service is down, which needs a decision. | Medium |
| Shift rosters and rotations | New roster table, a planning screen, changes to the daily roll-up | Medium |
| Configurable policies | Policy settings per organisation, read by both the roll-up and the app's policy engine | Medium |
| Device restriction | Recording a device per person and a rule in `clock_punch` | Medium |
| Contractor agencies | New tables, a role for agency supervisors, report grouping, headcount limits | Large |
| Kiosk mode | Finding one face among many (a different face-matching method), a kiosk login, tablet layout | Large |
| Web dashboard | A separate web application | Large |
| Payroll and HRMS integration | A public API with keys, per integration | Large, per system |
| Bulk onboarding, ID capture, mask screening | Import screens, document storage with retention rules, a second model | Medium each |
