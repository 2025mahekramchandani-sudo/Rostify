# RostIfy â€” Smart Roster Management System

RostIfy is a monthly workforce roster app for pod-based operations teams. It helps plan who works on what, when, across brands and processes â€” with clear rules, explainable coverage, and safe what-if changes.

The app is built as a React + Vite frontend and an Express + MongoDB API. Scheduling, validation, coverage, and simulation logic live on the server (`server/src/services/**`), so the UI stays simple and the rules stay testable.

> **Status:** working app with automated tests, production build verified, and a live deployment at **[<your-render-service>.onrender.com](https://<your-render-service>.onrender.com/)** (Render + MongoDB Atlas). The free instance may take 30â€“60 seconds to wake up after idle time.

**Live app:** [https://<your-render-service>.onrender.com/](https://<your-render-service>.onrender.com/)  
**Repository:** [https://github.com/2025mahekramchandani-sudo/Rostify](https://github.com/2025mahekramchandani-sudo/Rostify)

---

## Demo accounts

| Role | Email | Password | What they see |
| --- | --- | --- | --- |
| Employee | `riya.sharma@rostify.work` | `Employee@123` | Only their own monthly roster |
| Manager | `manager@rostify.work` | `Manager@123` | Full workspace |
| Pod Lead (Alpha) | `lead.alpha@rostify.work` | `PodLead@123` | Alpha pod scope |
| Pod Lead (Bravo) | `lead.bravo@rostify.work` | `PodLead@123` | Bravo pod scope |
| Pod Lead (Charlie) | `lead.charlie@rostify.work` | `PodLead@123` | Charlie pod scope |
| Pod Lead (Delta) | `lead.delta@rostify.work` | `PodLead@123` | Delta pod scope |

The login screen also includes quick-fill demo buttons.

---

## What the app includes

| Area | What it does |
| --- | --- |
| **My Roster (employee)** | Employee login shows only that employee's monthly roster, with day-by-day status (working/weekly off/leave/holiday/unassigned). If no roster exists, it shows a clear "not generated yet" state. |
| **Overview** | Monthly snapshot: coverage, roster status, leave, conflicts, workload and activity. |
| **Roster** | Generate/validate/publish monthly rosters, view by calendar/employee/process/day, edit draft cells, and review issues/suggestions. |
| **Coverage** | Process/day heatmap, gap details, and conflict review. |
| **Scenario Simulator** | Manager-only what-if simulation (leave, availability, allocation, capacity, etc.). Apply creates a new draft; it never mutates the base roster. |
| **Employees / Pods / Brands / Processes** | Core master data and operating calendars. |
| **Resource Allocation** | Assign employees to brand/process work with effective dates and capacity units. |
| **Leave** | Requests, impact preview, approvals, comp-offs, and holidays. |
| **Reports** | Monthly summary, CSV exports, and audit trail (manager). |
| **Settings** | Operating rules and user/account management. |

Role rules are enforced on the server. Employees can only access their own roster endpoint; pod leads are scoped to their pod; manager-only actions stay manager-only.

---

## Quick start

```bash
npm install
npm run install:all
cp server/.env.example server/.env   # Windows: Copy-Item server\.env.example server\.env
# set MONGODB_URI in server/.env
npm run seed -- --force
npm run dev
```

- Web: `http://localhost:5173`
- API: `http://localhost:4000/api/health`

For production:

```bash
npm run build
npm start
```

---

## Approach note

RostIfy keeps scheduling logic deterministic and server-side. The engine expands brand/process calendars into required shifts, plans weekly offs, assigns eligible people using hard constraints first, then scores soft preferences (load balance, same-day load, familiarity, preferences). If a shift cannot be filled safely, it becomes an explained conflict/suggestion instead of a silent bad assignment.

Details: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/SCHEDULING.md`](docs/SCHEDULING.md), [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

---

## Tell us how you think â€” the 8 questions

### 1. How did you model employees, brands, processes, pods, and their relationships?

Short version: separate MongoDB collections linked by references, with a join collection where the relationship needs extra data of its own.

### 2. How does your system generate a roster and determine whether it satisfies the required constraints?

The manager picks a month and hits **Generate draft** (`POST /api/rosters/generate`).
Behind that call, `roster.service` drives the engine:

1. **Load the context** â€” active employees, allocations valid on each date,
   brand and process calendars, public holidays, approved leave, availability
   overrides and the operating rules.
2. **Expand requirements** â€” for every date and every active process, if the
   brand calendar is open, the process calendar is open and no holiday applies,
   the process needs `minStaffing` (or the `minStaffingByDay` override) people.
3. **Plan weekly offs first** â€” one off per full ISO week inside the month, on
   the employee's preferred weekday if that's safe, otherwise a fallback day
   that doesn't drop any requirement they can cover below headcount. If no safe
   day exists, the off is skipped, an engine note is recorded and validation
   raises `weekly_off_gap`.
4. **Fill the open shifts** â€” most-constrained requirement first (fewest
   eligible candidates), then by date and process code. For each shift, only
   employees who pass *every* hard check are considered; the best score wins
   (`monthlyUnits + 0.5 Ã— todayUnits + 1.5 Ã— sameProcessCount âˆ’ 6 Ã—
   preferredProcess`), with `empId` as the tie-break.
5. **Try a limited reassignment** â€” if a shift is still empty, the engine may
   pull an eligible employee off another process where they're surplus that
   day, as long as nothing else breaks.
6. **Write entries** â€” one `RosterEntry` per employee per day: `working` (with
   brand, process, units), `weekly_off`, `leave`, `holiday` or `unassigned`.
7. **Validate and measure coverage** â€” `validation.service` scans the saved
   entries and context for critical, warning and info conflicts;
   `coverage.service` counts required vs filled shifts per process/day. The
   summary (`coveragePct`, `requiredShifts`, `filledShifts`, `critical`,
   `warnings`, `unsatisfied`) is stored on the `Roster`.

A roster counts as satisfying the constraints when every required shift is
covered by eligible people, no critical conflicts remain, and warnings have
been reviewed. If shifts remain unfilled, they show up as unsatisfied slots and
critical conflicts rather than disappearing. Publishing refuses while critical
conflicts exist when `blockPublishOnCritical` is on. The seeded months both
come out at 100% (991/991 and 931/931) with zero critical conflicts.

### 3. How did you handle the difference between single-resource brands and brands with multiple employees?

There isn't a separate "single-resource scheduler" â€” it falls out of how
allocations are set up. `Brand.resourceModel` is mostly a label for the UI and
reporting; the engine just looks at who is allocated.

The manager controls the pattern entirely in **Resource Allocation** â€” adding,
removing or moving an allocation revalidates open rosters immediately.

### 4. What happens when an employee manages all processes for a brand but is unavailable on a required working day?

Say Saffron Thread's only owner asks for leave on a working day, or the manager
records an availability override for them:

- **Leave request** â€” before anyone approves it, **Impact** shows what would
  happen: assignments removed, gaps created, affected dates/processes and
  suggested backups. When it's approved, comp-off is consumed if it's a Comp Off
  leave, affected month rosters are revalidated on the spot, and the approval
  returns any open critical conflicts touching that window.
- **What the manager sees** â€” a critical `coverage_gap` (or `no_coverage` if
  it drops to zero) on the affected process/day, with the requirement, who is
  counted, a plain-English explanation and a suggestion listing eligible
  backups with free capacity. Because the person is also on leave, validation
  flags `leave_conflict` for any day they were still assigned. The roster was
  not silently rewritten â€” the old assignment is now a visible problem.
- **How it gets fixed** â€” the manager picks the fix, and the app helps with each:
  1. **Simulator** â€” run the same leave/unavailability as a what-if on the base
     roster. It rebuilds only the affected dates, shows the coverage delta, new
     conflicts and recommendations ("Add a backup resource for CS" + named
     candidates), and **Apply as new draft** creates a fresh validated draft
     version while leaving the original roster untouched.
  2. **Manual edit** â€” in a draft, open the day cell, remove the old entry and
     assign an eligible backup, save, and the whole roster revalidates.
  3. **Change the setup** â€” add an allocation for a cross-skilled peer (which
     revalidates open rosters), or adjust minimum staffing if the requirement
     itself was wrong.
  4. **Can't be fixed?** â€” the gap stays critical and publishing is blocked
     under the default policy, so it can't be quietly ignored.

### 5. How does your system handle conflicting requirements or insufficient staffing?

By splitting hard constraints from soft preferences, and never letting the soft
side override the hard side.

- **Hard constraints** â€” active employee, not on leave, available that day,
  valid active allocation for that process on that date, has every required
  skill when `requireSkillMatch` is on, daily workload capacity not exceeded, no
  overlapping shift or duplicate process/day, not on a planned weekly off.
  These are checked before a candidate is even scored.
- **Soft preferences** â€” even monthly workload, not stacking too much on one
  day, preferred processes, familiar processes. These only affect the candidate
  score, so they break ties among valid choices and never create an invalid one.
- **If nothing feasible exists** â€” the shift is left unsatisfied and recorded as
  a critical conflict (`no_coverage` or `coverage_gap`) with the requirement,
  the assigned vs required count, a human explanation and a backup suggestion.
  The engine never invents an invalid assignment to make the number look good.
- **Severity decides what happens next** â€” critical conflicts block publishing
  (when the policy switch is on), warnings need a human look, info is advisory.
  Every conflict carries a stable key so acknowledging one as manager survives
  later revalidations; acknowledging doesn't hide the coverage numbers, it just
  records that a human has seen it.
- **Tools to resolve** â€” the simulator lets you test a what-if before
  committing, backup recommendations name eligible peers with free capacity,
  the leave impact preview shows the damage before approval, and manual day
  edits in a draft revalidate immediately.

### 6. Which parts of the process did you automate, and which did you leave under human control? Why?

**Automated (the math and the bookkeeping):**

- Expanding brand/process calendars and holidays into required shifts.
- Planning coverage-safe weekly offs and filling shifts deterministically with
  a fairness score.
- Detecting and deduplicating conflicts, computing coverage and summary stats.
- Revalidating affected rosters whenever leave, availability, allocations,
  calendars, rules or a manual edit changes something.
- Leave impact preview, what-if rebuilds with recommendations, and creating a
  new validated draft when a simulation is applied.
- CSV exports and audit logging of every mutation.

**Left to a human (decisions with consequences for people and clients):**

- Approving, rejecting or cancelling leave.
- Editing a day by hand and choosing which backup takes over.
- Deciding who is allocated to which brand/process, and the operating rules and
  guardrails.
- Publishing a roster, acknowledging conflicts, and applying or discarding a
  simulation.
- Creating/editing users, pods, brands, processes and holidays.

The mechanical parts â€” coverage arithmetic, fairness, spotting
every gap consistently â€” are where humans make mistakes and where a computer is
both faster and more honest. The judgement calls â€” approving someone's leave,
telling a client who will cover their account, publishing a schedule people
will rely on â€” need context the data doesn't have and a person accountable for
the call. I also chose a deterministic, explainable scheduler over an opaque AI
one for the same reason: when a manager asks "why is this shift uncovered?", the
app can point at the exact hard constraint that blocked each candidate.

### 7. If the company doubled its team and brand count, what would you change about your solution?

At 64 people and 36 brands, nothing structural needs to change â€” org setup is
all data and the seeded 32-person month generates in a single request without
breaking a sweat. If it kept growing (hundreds of people, hundreds of brands),
this is what I'd change, in order:

- **Move generation and simulation off the request cycle.**
- **Cache or partition the month context.**
- **Keep list endpoints paginated and watch the heavy reads.**
- **Make coverage/conflict storage wider or chunked if months get huge.**
- **Add real load tests and browser E2E to CI.**
- **Only then consider a stronger optimiser.**

The pod-scoping model already scales organisationally: each pod lead only ever
queries their own pod, and manager views stay organisation-wide.

### 8. If you had one additional week to work on this, what would you improve first?

1. **End-to-end browser tests + CI.** There are server tests and client helper
   tests, but the browser walkthrough was manual. A checked-in
   Playwright suite and a GitHub Actions workflow (tests + build on every push)
   would protect the important flows first.
2. **Month-boundary weekly offs.** Weekly-off entitlement is currently planned
   inside full 7-day weeks contained in the month, so the first/last partial
   weeks are left to the neighbouring month's roster. I'd add carry-over so
   edge weeks are handled explicitly.
3. **One-click fixes from suggestions.** Backup candidates are listed, but the
   manager still applies them via the simulator or a manual edit. A "assign
   this backup" action on the suggestion itself would save clicks.
4. **Pod-lead approval flow and publish notifications**, plus native Excel
   export, if the team wanted them.

---

## Assumptions

- Scheduling is day-level (not slot-level). Capacity is in workload units per day.
- Weekly-off entitlement is planned inside full ISO weeks contained in the month.
- One published roster per month is current; regenerating creates a new version.
- Leave is whole-day and inclusive.
- A brand being open and an employee being available are separate checks.
- Engine only assigns employees with an active, valid allocation for that process/date.
- Demo data/credentials are fictional; real deployments set env vars.

---

## Submission

| Item | Link |
| --- | --- |
| GitHub repository | [2025mahekramchandani-sudo/Rostify](https://github.com/2025mahekramchandani-sudo/Rostify) |
| Live app | [https://<your-render-service>.onrender.com/](https://<your-render-service>.onrender.com/) |
| Demo video | [RostIfy_Demo.mp4 â€” Google Drive](https://drive.google.com/file/d/12cWY4ytLaHZ4gsysS3e7BvHfNlP8Bx08/view?usp=sharing) |
| Approach note | [Approach note](#approach-note) (and the 8 answers above) |
| LinkedIn | [Pavan Wagh â€” LinkedIn](https://www.linkedin.com/in/pavan-wagh-0bb420329/) |

---

## Docs

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- [`docs/SCHEDULING.md`](docs/SCHEDULING.md)
- [`docs/TESTING.md`](docs/TESTING.md)
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)
- [`docs/WALKTHROUGH.md`](docs/WALKTHROUGH.md)
- [`docs/PLAN.md`](docs/PLAN.md)
- [`AGENTS.md`](AGENTS.md)

