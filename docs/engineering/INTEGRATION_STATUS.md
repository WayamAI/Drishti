# Integration Status — Demo Sprint

Backend: `MedGuard_Shield_Backend` @ `demo/ceo-walkthrough` (PR #5, open, not merged). Frontend: `feat/production-frontend`.

| Feature | Status | Notes |
|---|---|---|
| Backend health (`/healthz`) | PASS | `{"status":"ok","service":"drishti-api","version":"0.3.0"}` on :4100 |
| Frontend dev server | PASS | vite on :8080, already running against correct cwd |
| `.env.local` API base URL | PASS | `VITE_API_BASE_URL=http://localhost:4100`, gitignored |
| Login contract (Bearer-only access token) | PASS | `POST /api/auth/login` returns `data.token` + `data.refreshToken` in body; `set-cookie` only carries the refresh cookie. Access token has no cookie dependency. |
| Safety worktree | PASS | `../Drishti_demo_safe` checked out on `main` |

## Block 0 — Setup and safety net: PASS

Backend and frontend dev servers were already running against the correct project directories (confirmed via `lsof` + cwd check), just needed verifying, not restarting. Login verified end-to-end against the real backend with the Meridian `admin@wayam.ai` account.

## Block 1 — API layer and auth: PASS

| Feature | Status | Notes |
|---|---|---|
| Generated API types | PASS | `openapi/openapi.json` snapshot committed from the backend; `npm run api:types` → `src/api/types.gen.ts` via `openapi-typescript`. Hand-written `apiTypes.ts` kept where it adds view-model shaping; reconciled incrementally per screen in later blocks. |
| CSRF on refresh/logout | PASS | `apiClient.ts` now sends `X-Drishti-Csrf: 1` on `/api/auth/refresh` and `/api/auth/logout`. |
| 401 → refresh → retry once | PASS (pre-existing) | `AuthProvider.tsx` already distinguished conclusive (401/403) vs. inconclusive (429/5xx/network) refresh failures, with backoff and a single-flight guard. No change needed beyond CSRF. |
| "Your session ended…" message | PASS (pre-existing) | Exact copy already present in `Login.tsx`. |
| Backend-unreachable vs. empty list | PASS (pre-existing) | `ApiError.isNetworkError` (status 0) already distinct from a successful empty array; `DataState`/`describeApiError` already render "Can't reach the backend". |
| Error toasts: message + requestId | PASS | New `notifyApiError()` in `apiErrors.ts` appends `(Ref: <requestId>)` when the server's error envelope has one; wired into all 8 existing `notify.error(...)` call sites (Assets, Access, Controls, Policies, Remediation, Threats, Risks, Vendors). |
| 429 backoff honoring `Retry-After` | PASS | `useApiQuery`/`useApiList` retry delay now uses the server's `Retry-After` on a 429 instead of blind exponential backoff. |
| 30s polling, ≤6 queries/tick, paused when hidden | PASS (pre-existing) | `useApiQuery` already defaults to a 30s `refetchInterval` with `refetchIntervalInBackground: false` (pauses when the tab/window isn't focused); the ≤6-queries/tick budget is enforced by which hooks Dashboard calls (Block 2). |
| Login with MFA | PASS | `Login.tsx` + `AuthProvider.tsx` now recognise `MFA_REQUIRED` on `/auth/login` and resubmit with `mfaCode` on the same endpoint (no separate verify call, per the handoff doc). |
| Forgot / reset password | PASS | New `ForgotPassword.tsx` (`/forgot-password`) and `ResetPassword.tsx` (`/reset-password?token=...`), wired to `POST /api/auth/forgot-password` and `POST /api/auth/reset-password`. |
| Accept invite | PASS | New `AcceptInvite.tsx` (`/accept-invite?token=...`), wired to `POST /api/auth/accept-invite`. |
| `npm run lint` / `tsc --noEmit` | PASS | Clean. |
| `npm run test` (299 tests) | PASS | All pass. |
| `live-backend.test.tsx` against real backend | 10/12 PASS | 2 failures are a seed-data gap, not a frontend bug — see `BACKEND_REQUESTS.md` (Meridian's seeded risks have no EXTREME band). |

**Test now in Chrome:**
- Sign in at `http://localhost:8080/login` with a Meridian account (`admin@wayam.ai` / `analyst@wayam.ai` / `viewer@wayam.ai`).
- Click "Forgot password?" on the login screen, submit an email, confirm the "check your inbox" notice.
- Check Mailpit (`http://localhost:8025`) for the reset email, open its link (`/reset-password?token=...`), set a new password, confirm it signs in after.
- Trigger any mutation that fails (e.g. disconnect the backend) and confirm the toast shows a message plus a `(Ref: ...)` id.
- Leave a tab open and idle past an access-token expiry (or throttle the clock) to see the silent 401→refresh→retry.
