# RostIfy — demo walkthrough script

A tight 4-minute script for presenting the app live. Every number below comes from
the seeded dataset for **December 2026** (re-run `npm run seed` before a demo so the
counts match).

## Before you start

```powershell
npm run seed        # idempotent; add `-- --force` to reset to a clean dataset
npm run dev         # API :4000 + Vite :5173  -> open http://localhost:5173
# or, production build:
npm run build && npm start                  # http://localhost:4000
```

Sign in as **manager@rostify.work / Manager@123** (or use the quick-fill button).
Pod-lead login: **lead.alpha@rostify.work / PodLead@123**.

---

## 1. Login — 0:00–0:20

> "RostIfy is a focused monthly roster app for pod-based operations teams. There
> are two roles: a manager sees the whole organisation, a pod lead sees only their
> pod. I'll sign in as the manager."

Click the **Meera Raghavan · manager@rostify.work** quick-fill card, then **Sign in**.

## 2. Dashboard — 0:20–0:50

> "This is December 2026, organisation-wide: 32 active employees across four pods,
> 18 clients and 36 service lines. The December roster is published at 100%
> coverage — 991 of 991 required shifts covered, zero critical conflicts. The
> Dashboard keeps the month to four things: the greeting and status hero, three
> KPIs, the coverage watchlist and the action queue."

Point out the light/dark theme toggle in the header.

## 3. Roster Board — 0:50–1:50

Open **Roster Board**.

> "Five views — calendar, by employee, by service line, by day, and issues. Each
> cell is one person's day; CS, ACC and RET are service-line codes, WO is a weekly
> off. Clients have their own calendars too — Indigo Ink runs Mon–Fri, Rasoi
> Rituals runs Tue–Sun, and Nimbu & Co is open all seven days including public
> holidays — so not everyone follows the same week. Published rosters are immutable
> snapshots, so this one is read-only."

Switch the month to **January 2027** (draft).

> "January is a validated draft. Clicking a cell opens the day editor — I can change
> the status or remove an entry, and saving revalidates the whole roster and writes
> an audit entry."

Open a cell, show the editor, **Close**. Point at **Validate** and **Publish**.

> "A manager validates, then publishes, which creates a new immutable version. The
> board always opens the latest version for the month, so there is no version picker
> to wade through."

## 4. Coverage Radar — 1:50–2:20

Open **Coverage Radar**.

> "A heatmap of every service line against every day. Green means adequately
> staffed, grey means the process is closed that day. Clicking a cell shows required
> versus assigned versus shortfall, and exactly who is covering it."

Click a green cell, show the detail modal, close it. Point at the daily coverage
chart and brand ranking.

## 5. Leave and Insights — 2:20–3:20

Open **Leave** → **Impact** on a pending request.

> "Before approving, the manager sees how many assignments would be removed, how
> many gaps created, which dates and service lines are affected, and who could
> cover."

Close. Open **Insights**.

> "Monthly summary, service-line coverage, employee utilisation, leave summary, CSV
> exports — and the audit trail, which records every mutation with before/after
> JSON."

Open the **Audit trail** tab, expand one row.

## 6. People, Assignments and setup — 3:20–3:50

Open **People**, **Assignments** and **Clients** briefly.

> "People holds skills, weekly-off preferences and date-specific availability.
> Assignments links employees to client service lines with effective dates and
> capacity units. Clients and Teams hold the operating calendars and service-line
> staffing rules."

## 7. Pod-lead scope and theme — 3:50–4:10

Sign out, sign in as **Aditya Kulkarni · lead.alpha@rostify.work**.

> "The organisation shrinks to Alpha: 7 employees, 367 shifts, and manager-only
> actions are blocked on the server, not just hidden in the UI."

Toggle the theme to dark and reload.

> "The theme choice is remembered in the browser and applied before the app paints."

## Close

> "That's RostIfy: deterministic scheduling, explainable coverage and immutable
> roster history in a simple roster workspace."

---

## 60-second version

| Time | Screen | One line |
| --- | --- | --- |
| 0:00 | Login | Two roles: manager org-wide, pod lead scoped. |
| 0:05 | Dashboard | 32 employees, 100% published coverage, 0 conflicts. |
| 0:15 | Roster Board | Five views; published is read-only, draft is editable. |
| 0:30 | Day editor | Edit a day, revalidates, audit-logged. |
| 0:38 | Coverage Radar | Service-line × day heatmap with per-cell detail. |
| 0:46 | Leave | Approval impact preview before approving. |
| 0:52 | Insights | CSV exports and audit trail. |
| 0:56 | Pod lead | 7 employees, server-enforced scope. |

## If something goes wrong

- **Counts look different** — the dataset is date-relative; run `npm run seed -- --force`.
- **Login fails** — the seed was run before a credential change; re-seed with `--force`.
- **A page is missing for a pod lead** — manager-only routes are blocked on the server by design.
