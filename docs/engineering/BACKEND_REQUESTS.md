# Backend Requests / Issues

Log of anything found during frontend integration that needs a backend change. The backend repo is owned by a separate session — do not edit it; file issues here instead.

## Open

- **Policies `documentUrl` / `policyLibraryUrl` fields missing.** Neither field exists anywhere in `openapi.json` or `FRONTEND_HANDOFF.md` as of this sprint (not even flagged pending). Policies' documented CRUD surface (`/policies`, `/policies/:id`, `/policies/:id/archive`, `/policies/:id/controls/:controlId`) has no document/library URL. Frontend will build the "Open document" / "Policy library" UI against the handoff doc's described shape, degrading to plain text / hidden link when absent, until these fields ship.
- **Meridian Health System's seeded risks have no EXTREME band.** `GET /api/risks` for `admin@wayam.ai` returns 8 risks: 1 CRITICAL, 2 HIGH, 3 MODERATE, 2 LOW — no EXTREME. Two pre-existing frontend tests (`live-backend.test.tsx`: "matrix data carries the seeded LOW..EXTREME spread" and "F5 · Risk Register renders API bands including EXTREME") assert an EXTREME-band risk exists (e.g. "Billing Engine DB") and fail against the real backend for this reason, not a frontend defect. If the CEO demo wants to show the EXTREME band in the risk matrix/distribution, the seed needs at least one EXTREME risk for Meridian.
