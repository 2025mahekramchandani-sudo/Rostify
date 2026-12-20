# AGENTS.md — RostIfy

Persistent development rules for this repository. Read this before changing code.

## Project

Smart Roster Management System ("RostIfy"), a workforce operations platform.
Monorepo: `client/` (React + Vite, JavaScript) and `server/` (Express + Mongoose, CommonJS).
Single root `npm` workflow. Node 20+.

## Stack rules (do not replace)

- Frontend: React, Vite, React Router, Lucide icons, hand-written CSS design system in `client/src/styles`.
- Backend: Node, Express, REST, layered `routes -> controllers -> services -> models`.
- Database: MongoDB via Mongoose. Never hardcode connection strings.
- Auth: JWT (httpOnly cookie + Bearer fallback), bcrypt hashes, server-side role checks.
- Tests: Vitest + Supertest against a real MongoDB test database.
- Do not add UI frameworks, chart libraries, state managers, or ORMs. Charts are hand-built SVG.

## Architecture rules

- Scheduling, coverage, validation and simulation logic lives in `server/src/services/**` only.
  Controllers may not contain scheduling math; React components may not either.
- All roster dates are calendar strings `YYYY-MM-DD` (UTC-free day math). Never use local-time Date parsing.
- Hard constraints beat soft preferences. Never silently emit an invalid roster.
- Published rosters are immutable snapshots. Regenerating creates a new draft version.
- Simulations never mutate a roster. Applying a simulation creates a new validated draft.
- Every mutation of operational data writes an AuditLog entry via `services/audit.service.js`.
- Role checks are enforced in backend middleware/services; frontend hiding is cosmetic only.

## Code rules

- Prefer reuse: shared UI primitives in `client/src/components/ui`, shared services in `server/src/services`.
- Keep functions small and explainable; deterministic ordering everywhere (sort by stable keys).
- No dead buttons, no fake statistics, no placeholder data in the UI.
- Update `docs/` when behaviour changes.

## Commands

- `npm run dev` (api 4000 + web 5173), `npm run seed`, `npm test`, `npm run build`.
- Never commit `.env`. Use `.env.example` as the template.
