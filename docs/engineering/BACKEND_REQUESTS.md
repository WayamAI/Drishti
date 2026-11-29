# Backend Requests / Issues

Log of anything found during frontend integration that needs a backend change. The backend repo is owned by a separate session — do not edit it; file issues here instead.

## Open

None currently.

## Resolved

- **OpenAPI request bodies are now published for account/admin writes (B4).** `POST /api/members/invites`, `PATCH /api/members/{userId}/role`, `POST /api/api-keys`, `POST /api/auth/change-password`, and the MFA confirm/disable routes all now carry a `requestBody` schema in `openapi.json`. `/api/auth/mfa/enroll` correctly has none — it takes no body, reading only the authenticated session.

- **Policy `documentUrl` / organization `policyLibraryUrl` are available.** The current backend `openapi.json` and live responses include both nullable fields. `/api/organization/settings` returned HTTP 200 for admin, analyst and viewer; frontend now validates exact Google Docs/Drive hosts before rendering links and safely renders other values as text.
- **Current-user MFA state is now exposed (B4).** Live `POST /api/auth/login` and `GET /api/auth/me` both include `mfaEnabled` for every role (confirmed for `admin@wayam.ai` and `analyst@wayam.ai` on 2026-11-29). My Account reads it directly from `useCurrentAccount()`; non-admins now see a true Enabled/Not enabled badge instead of "Unavailable".
- **Identities CSV export now works (B4).** Live `GET /api/identities?format=csv` returns `text/csv` with the expected columns (ID, Display Name, Email, Kind, Department, Role, Active, MFA Enabled, Active Grants, Archived). The Identities table now has a CSV export action wired to the current server filters, matching every other list export.
- **Meridian audit chain now verifies intact (B4).** Live `GET /api/audit/verify` returned `intact: true`, `checked: 20`, `firstBrokenId: null` against the fresh `medguard_demo` seed on 2026-11-30 (previously `intact: false` at event 2).
- **Meridian Health System's seeded risks now include an EXTREME band (B4).** Live `GET /api/risks` for `admin@wayam.ai` against the fresh seed returns `{"MODERATE":3,"LOW":2,"EXTREME":1,"CRITICAL":1,"HIGH":1}`. Both previously-failing live assertions (`live-backend.test.tsx`: "matrix data carries the seeded LOW..EXTREME spread" and "F5 · Risk Register renders API bands including EXTREME") now pass against the real backend.
