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

Sign in as **manager@pvn.demo / Manager@123** (or use the quick-fill button).
Pod-lead login: **lead.alpha@pvn.demo / PodLead@123**.

---

## 1. Login — 0:00–0:20

> "RostIfy is a smart roster management system for pod-based operations teams. There
> are two roles: a manager sees the whole organisation, a pod lead sees only their
> pod. I'll sign in as the manager."

Click the **Meera Raghavan · manager@pvn.demo** quick-fill card, then **Sign in**.

## 2. Overview — 0:20–0:50

> "This is December 2026, organisation-wide: 32 active employees across four pods,
> 18 brands and 36 processes. The December roster is published at 100% coverage —
> 991 of 991 required shifts covered, zero critical conflicts, zero gaps. Below are
> today's snapshot, workload by pod, the coverage trend and what needs attention."

## 3. Roster planner — 0:50–1:50

Open **Roster**.

> "Five views — calendar, by employee, by process, by day, and issues. Each cell is
> one person's day; CS, ACC and RET are process codes, WO is a weekly off. Brands
> have their own calendars too — Indigo Ink runs Mon–Fri, Rasoi Rituals runs Tue–Sun,
> and Nimbu & Co is open all seven days including public holidays — so not everyone
> follows the same week. Published rosters are immutable snapshots, so this one is
> read-only."

Switch the month to **January 2027** (draft).

> "January is a validated draft. Clicking a cell opens the day editor — I can change
> the status or remove an entry, and saving revalidates the whole roster and writes
> an audit entry."

Open a cell, show the editor, **Close**. Point at **Validate** and **Publish**.

> "A manager validates, then publishes, which creates a new immutable version."

## 4. Coverage Intelligence — 1:50–2:20

Open **Coverage Intelligence**.

> "A heatmap of every process against every day. Green means adequately staffed,
> grey means the process is closed that day. Clicking a cell shows required versus
> assigned versus shortfall, and exactly who is covering it."

Click a green cell, show the detail modal, close it.

## 5. Scenario Simulator — 2:20–3:10 (manager only)

Open **Scenario Simulator**.

> "This answers 'what if' without touching a real roster."

Choose **Leave request** → **EMP-005 · Pooja Bhatt** → **21 Dec 2026** → **Run simulation**.

> "Coverage drops from 100% to 99.8%, two shifts become uncovered, two new critical
> conflicts appear — and here is exactly what changed: assignments, statuses,
> coverage, conflicts, unmet shifts. It also recommends backups who have free
> capacity that day. Applying creates a new validated draft; discarding changes
> nothing."

Click **Discard scenario**.

## 6. Leave and Reports — 3:10–3:50

Open **Leave Management** → **Impact** on a pending request.

> "Before approving, the manager sees how many assignments would be removed, how
> many gaps created, which dates and processes are affected, and who could cover."

Close. Open **Reports**.

> "Monthly summary, version history, process coverage, employee utilisation, leave
> summary, CSV exports — and the audit trail, which records every mutation with
> before/after JSON."

Open the **Audit trail** tab, expand one row.

## 7. Pod-lead scope — 3:50–4:10

Sign out, sign in as **Aditya Kulkarni · lead.alpha@pvn.demo**.

> "The simulator disappears and the organisation shrinks to Alpha: 7 employees,
> 367 shifts. Manager-only actions are blocked on the server, not just hidden in
> the UI."

## Close

> "That's RostIfy: deterministic scheduling, explainable coverage, and safe what-if
> planning on top of an immutable roster history."

---

## 60-second version

| Time | Screen | One line |
| --- | --- | --- |
| 0:00 | Login | Two roles: manager org-wide, pod lead scoped. |
| 0:05 | Overview | 32 employees, 100% published coverage, 0 conflicts. |
| 0:15 | Roster | Five views; published is read-only, draft is editable. |
| 0:30 | Day editor | Edit a day, revalidates, audit-logged. |
| 0:38 | Coverage | Process × day heatmap with per-cell detail. |
| 0:46 | Simulator | Leave what-if: 99.8%, 2 gaps, backups, discard. |
| 0:55 | Pod lead | Simulator gone, 7 employees, server-enforced scope. |

## If something goes wrong

- **Counts look different** — the dataset is date-relative; run `npm run seed -- --force`.
- **Login fails** — the seed was run before a credential change; re-seed with `--force`.
- **Simulator missing** — you are signed in as a pod lead; that is correct behaviour.
