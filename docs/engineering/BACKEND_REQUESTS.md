# Backend Requests / Issues

Log of anything found during frontend integration that needs a backend change. The backend repo is owned by a separate session — do not edit it; file issues here instead.

## Open

- **Meridian audit chain fails integrity verification.** Live `GET /api/audit/verify` returned `intact: false`, `checked: 125`, `firstBrokenId: 2` on 2026-11-29. The frontend displays the failure indicator without modifying or hiding audit records. Please inspect the seeded/recorded chain around event 2 and repair the source data or verifier as appropriate.
- **Meridian Health System's seeded risks have no EXTREME band.** `GET /api/risks` for `admin@wayam.ai` returns 8 risks: 1 CRITICAL, 2 HIGH, 3 MODERATE, 2 LOW — no EXTREME. Two pre-existing frontend tests (`live-backend.test.tsx`: "matrix data carries the seeded LOW..EXTREME spread" and "F5 · Risk Register renders API bands including EXTREME") assert an EXTREME-band risk exists (e.g. "Billing Engine DB") and fail against the real backend for this reason, not a frontend defect. If the CEO demo wants to show the EXTREME band in the risk matrix/distribution, the seed needs at least one EXTREME risk for Meridian.

## Resolved

- **Policy `documentUrl` / organization `policyLibraryUrl` are available.** The current backend `openapi.json` and live responses include both nullable fields. `/api/organization/settings` returned HTTP 200 for admin, analyst and viewer; frontend now validates exact Google Docs/Drive hosts before rendering links and safely renders other values as text.
