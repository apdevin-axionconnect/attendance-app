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

**What "built" means here:** the feature has server and screen tests that pass.
None of it has been run on a physical phone yet; see
`docs/manual-test-script.md`.

## Feature by feature

| Truein feature | This app | Notes |
| --- | --- | --- |
| Selfie clock-in with face recognition | **Built** | A selfie is taken at clock-in and compared with the enrolled face. |
| Refuse a punch on a face mismatch | **Built, as an option** | Each organisation chooses: flag for review (default) or reject at once. Offline punches and a face service that is down cannot be refused on the spot; those are flagged. |
| GPS geofencing, clock in only at approved sites | **Built** | Outside the area the punch is saved but flagged, by design. |
| Multiple sites | **Built** | |
| Offline attendance with later sync | **Built** | |
| Multiple in/out and break tracking | **Built** | |
| Shifts with grace periods | **Built** | |
| Bulk shift assignment | **Built** | "Put everyone on this shift", or a list of people in one request. |
| Shift rosters and rotations | **Not built** | A person is on one shift until moved. No day-by-day roster, no automatic rotation, no planning ahead. |
| Overtime, late and half-day rules | **Partly built** | Three rules per organisation: half-day threshold, overtime grace, face-mismatch action. Truein describes "70+ configurable policies". |
| Automated timesheet and payroll-ready reports | **Built** | Monthly or weekly, per site and per contractor, with CSV export. |
| Payroll and HRMS integration | **Partly built** | A keyed, read-only timesheet export any system can call (`GET /api/v1/timesheets`). No ready-made connector for a named payroll product. |
| Leave management with approval | **Built** | |
| Staff self-service: my attendance, my shift | **Built** | Month calendar, weekly hours, shift on Home. |
| Staff self-service: correct a missed punch | **Built** | Request, approval, and an audit mark on the punch that results. |
| Real-time dashboard across sites | **Built** | Live board, filterable by site. |
| Review of flagged entries | **Built** | |
| Anomaly detection | **Partly built** | Flags fake GPS, outside the area, no selfie, clock mismatch, late sync, face mismatch and a different phone. No "impossible travel" or overtime-spike detection. |
| Restrict clock-in to the person's own device | **Built** | The first phone is remembered; another is flagged; an admin can reset it. |
| Contractor agencies, headcount limits, contractor-wise reports | **Partly built** | Contractors, who comes from each, a headcount limit, and reports per contractor. No agency supervisor login, no pay rates, no daily clock-in caps. |
| Web dashboard for admins | **Partly built** | A read-only page at `/admin`: who is in and the monthly report. Every change is still made in the app. |
| Push notifications | **Built** | |
| Kiosk mode: one shared tablet at the gate | **Not built** | See below. |
| Bulk onboarding from a spreadsheet | **Not built** | See below. |
| Government ID and document expiry capture | **Not built** | See below. |
| Face mask screening | **Not built** | See below. |

## Not built, and why

| Gap | Why it was left |
| --- | --- |
| Kiosk mode | It needs to find one face among everyone in the organisation, which gives far more false matches than checking one person's selfie against their own face. Doing it responsibly means measuring a new threshold on real faces and adding a "not me" step. That cannot be validated without people to test it on. |
| Government ID capture | These documents are more sensitive than selfies. Storing them needs decisions that are the organisation's to make: how long they are kept, who may open them, and what happens when someone leaves. |
| Bulk onboarding | People create their own account and password, so the app cannot create accounts on their behalf. A pre-approved list (name, site, shift) applied when each person joins is possible and not yet done. |
| Face mask screening | It needs a mask-detection model. The project has none. |
| Shift rosters and rotations | A day-by-day roster changes the daily roll-up, the heart of the reports. It deserves its own piece of work with the two rule engines kept in step. |
