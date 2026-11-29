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

## Block 2 — Dashboard and Risk Register: PASS

Most of this block was already built and already real: Dashboard's headline figures, Action Centre, Exposure panel and risk matrix were all wired to live hooks (`useAssets`, `useRisks`/`useRiskMatrix`, `useRawDataFlows`, `useVendors`, `useAccessSummary`, `useThreatSummary`) with no mock data, and the Action Centre's deep links were already pre-filtered (`/threats?severity=CRITICAL`, `/risks?band=EXTREME`, `/access?flaggedOnly=true`). The Risk Register's URL-backed `open=` param, matrix, table and four-factor side panel were already in place too.

| Feature | Status | Notes |
|---|---|---|
| Dashboard headline figures | PASS (pre-existing) | All computed from live endpoints; no hardcoded composite score. |
| Action Centre deep links | PASS (pre-existing) | Pre-filtered query strings into Threats/Risks/Vendors/PHI Flow/Access. |
| Risk distribution | PASS (pre-existing) | `MiniBar` + per-band counts on both Dashboard and Risk Register. |
| Risk matrix | PASS (pre-existing) | Shared `RiskMatrix` component, both pages, click-through to the register with the row pre-selected. |
| Risk side panel — four factors | PASS (pre-existing) | Likelihood/impact/exposure/control gap, from the API, never re-derived client-side. |
| Risk side panel — reasons + history | **NEW** | Added `GET /api/assets/:id/risk-history` hook (`useAssetRiskHistory`) and a History section in the drawer: each past recomputation's reason (mapped from the `RiskChangeReason` enum), score/band/delta and who changed it, newest first. |
| Risk side panel — overrides | **NEW** | Added `POST /api/assets/:id/assessment` mutation (`useAssessAsset`) and an "Override assessment" disclosure: likelihood/impact (always required judgement) plus optional exposure/control gap pins, matching the backend's override contract exactly (supplying either pins it against auto-derivation). |
| Recompute | PASS (pre-existing) | `POST /api/risks/:assetId/recompute`, already wired. |
| URL state | PARTIAL | `open=<riskId>` is bidirectional (selecting a row updates the URL, a deep link opens the drawer). The band filter chip is read from the URL on deep-link/mount but not written back as the user changes it — a narrower gap than "no URL state," not fixed here to avoid scope creep this close to the deadline. |
| `npm run lint` / `tsc --noEmit` / `npm run test` | PASS | Clean; 299/299. |

**Not exercised against the live Meridian data**: the new override mutation (`POST /assets/:id/assessment`) was verified against the backend's route/schema source, not fired against the real demo org — a smoke test would have written a spurious history row into tonight's dataset. Please exercise it once in Chrome yourself before the demo if you want it proven end-to-end.

**Test now in Chrome:**
- Open a risk's side panel from either the Dashboard matrix or the Risk Register, confirm the four factors, then scroll to History and confirm past recomputations list with a plain-language reason.
- Click "Override assessment", change likelihood/impact (and optionally pin exposure or control gap), save, and confirm the toast + an updated History row.
- From the Dashboard, click an Action Centre finding (e.g. "Vendors without a valid BAA") and confirm the destination screen opens pre-filtered. Note: "Assets at extreme risk" won't appear in Meridian's current seed data — see the EXTREME-band gap logged in `BACKEND_REQUESTS.md`.

## Block 3 — Inventory: PASS

| Feature | Status | Notes |
|---|---|---|
| Assets list and drawer | PASS | Live Meridian asset list opened a detail drawer from a real row; drawer tabs and empty/error/role states pass the focused Assets suite. |
| PHI Inventory | PASS | New `/phi-inventory` route reads `GET /api/phi-inventory`; live check rendered all 4 API categories and record counts. Create is role-gated and writes through `POST /api/phi-types`. |
| PHI Flow map and inspector | PASS | Live check rendered 10 API flows. A live unencrypted ribbon uses the critical red token, opens the flow inspector, and raises a remediation prefilled with `CONTROL` source and the actual flow context. |
| PHI Flow SVG export | PASS | Live interaction check confirmed Export creates and clicks an `image/svg+xml` blob containing an SVG document. |
| Vendors | PASS | Live check rendered 5 vendors and surfaced the 3 non-SIGNED BAA records; the focused suite covers status, risk, systems, empty and backend-error states. |
| Focused Assets/Vendors/mapping/resilience suites | PASS | 55/55 tests. |
| Full frontend gates | PASS | `npm run lint`, `npm run build`, and `npm test` (302/302). The unconfigured full-suite live cases are not evidence of backend reachability; the 8 targeted live assertions above were run separately against port 4100. |

**Test now in Chrome:**
- Open `http://localhost:8080/assets`, select an asset, and inspect its PHI, flows, access, vendors and threat tabs.
- Open `http://localhost:8080/phi-inventory` and compare the category and volume values with the API-backed rows.
- Open `http://localhost:8080/phi-flow`, select a red unencrypted ribbon, raise remediation and confirm the form is prefilled; cancel without saving, then export and open the downloaded SVG.
- Open `http://localhost:8080/vendors` and check BAA statuses, connected systems and risk bands against the live register.

## Block 4 — Operations: PASS

| Feature | Status | Notes |
|---|---|---|
| Threat transitions | PASS | Live Threat drawer exposes exactly the `allowedTransitions` returned for that record; status writes use `POST /api/threats/:id/status`. |
| Threat remediation handoff | PASS | Live Threat opens the real Remediation form with threat title/context, owner picker and due-date field prefilled/available; test cancels before creating a record. |
| Access flags and actions | PASS | Live Access Review renders API flags plus Mark reviewed, Reduce level and Revoke controls. Their requests are distinct: review POST, level PATCH, revoke POST. |
| Remediation ownership and due date | PASS | Live owner picker reads the backend member list; write-contract tests verify assignment and create payloads carry `ownerId` / `dueAt`. |
| Resolved vs. Risk accepted | PASS | Summary test checks separate RESOLVED and ACCEPTED counts/labels; write tests preserve the distinct statuses. |
| Focused operations suites | PASS | 53/53 tests across Access/Threats, Remediation, governance, and mutation hooks. |
| Full frontend gates | PASS | `npm run lint`, `npm run build`, and `npm test` (311/311). |

**Live mutation safety:** No access grant, threat, or remediation was changed in Meridian. Transition/action controls were read from the live API; write paths and payloads were verified using mocked request boundaries and backend OpenAPI.

**Test now in Chrome:**
- Open `/threats`, inspect an actionable threat, confirm only its offered status transitions appear, and open Raise remediation; verify owner and due date are available, then cancel without saving.
- Open `/access`, select a flagged grant and inspect its flags plus Mark reviewed, Reduce level and Revoke controls. Do not submit changes to demo access records unless you intend to change the seeded data.
- Open `/remediation` and verify owner/due fields and separate Resolved / Risk accepted counts and statuses.

## Block 6 — Admin: PASS WITH BACKEND ISSUE

| Feature | Status | Notes |
|---|---|---|
| CSV/XLSX templates and import | PASS | Both template formats download through the authenticated API client. Live templates returned HTTP 200 (CSV 104 bytes, XLSX 6,531 bytes); UI accepts both formats and keeps dry-run preview separate from confirm. Import tests cover row/field errors and “Nothing was imported.” |
| Members | PASS | Admin-only invite, role change, deactivate and reactivate actions use the backend routes. UI locks role/deactivation for the last active admin; backend conflict errors remain visible. Non-admins see no member actions. |
| API keys | PASS | Admin-only list/create/revoke; secret is shown in a one-time modal, removed from mutation cache, and cleared on close. Analysts/viewers see no API-key controls. Live list currently has 0 keys. |
| Notifications | PASS | Bell uses live unread count and feed, with mark-one/read-all mutations and record deep links. Live unread count and feed are both 0; empty state renders when opened. |
| Password and sessions | PASS | My Account has current/new password change and active-session revoke/revoke-others controls. Live sessions endpoint returned 60 active sessions; none were revoked during this integration. Repeated login probes during verification may have created some of these, so review the session list before the demo. |
| MFA setup/disable | PARTIAL | Enroll, confirm, recovery-code display, and disable flows are wired and mocked-write tested. Admin MFA status is derived from the member record; non-admin status is explicitly “Unavailable” because `/auth/me` omits `mfaEnabled`. Backend request is logged in `BACKEND_REQUESTS.md`. |
| Role-aware menus | PASS | Audit Trail and Data Import are hidden for analysts/viewers; member and API-key actions are ADMIN-only. |
| Focused Admin suites | PASS | 75/75 across imports, notifications, members/API keys, account settings, and role gates. |
| Full frontend gates | PASS | `npm run lint`, `npm run build`, TypeScript, and `npm test` (348/348 across 28 files). |

**Live mutation safety:** No invites, member role changes, deactivations, API keys, password changes, MFA changes, imports, or session revocations were submitted to Meridian. These write flows are covered by mocked API-boundary tests; template and list endpoints were read live.

**Test now in Chrome:**
- Open `/import`; download both templates and select an `.xlsx` file to inspect its dry-run preview. Do not confirm an import unless you intend to modify Meridian data.
- Open `/users` as an admin; verify the last active admin cannot be demoted/deactivated. Open Invite member and API-key creation, but do not submit against the demo organization unless intended.
- Open `/settings`; review password, MFA and session controls. The backend does not report MFA status to non-admins; the UI labels this unavailable rather than guessing.
- Open the notification bell; the live feed is currently empty. The session list currently reports 60 active sessions and should be reviewed before revoking anything.

## Block 7 — Exports and downloads: PARTIAL (IDENTITIES BACKEND GAP)

| Feature | Status | Notes |
|---|---|---|
| CSV exports on supported list screens | PASS | Shared DataTable export sends current server filters/search through `api.download()` and omits page/pageSize. Live filtered CSVs returned: Assets 2 HIGH, Vendors 1 MISSING BAA, Access 6 flagged, Threats 1 HIGH, Risks 2 HIGH, Remediations 3 OPEN, Controls 4 PARTIAL, Policies 2 ACTIVE. |
| PHI Inventory CSV | PASS | Live API CSV returned 4 categories. Since the endpoint ignores `search`, the download uses the currently filtered API rows and preserves exact numeric values. |
| Audit CSV | PASS | Uses the same active server filters and authenticated API download; live response was a non-empty `audit-log.csv`. |
| Reports PDF/CSV | PASS | Live `/api/reports/risk-assessment.pdf` and `.csv` returned non-empty files with the expected filenames. |
| Import templates | PASS | Live CSV and XLSX templates both returned valid content types and non-empty files. |
| PHI Flow SVG | PASS | Live UI test verified the download is an SVG document; the SVG keeps the API-derived nodes/flows and encryption colors. |
| Identities CSV | BLOCKED (backend) | Live `GET /api/identities?format=csv` returns JSON. No export button is offered; see `BACKEND_REQUESTS.md`. |
| Focused export tests | PASS | Shared export tests verify Bearer auth, current filters, pagination exclusion, and local filtered-row export. |
| Full frontend gates | PASS | `npm run lint`, `npm run build`, TypeScript, and `npm test` (350/350 across 29 files). |

**Test now in Chrome:**
- Exercise Export CSV from Assets, Vendors, Access, Threats, Risks, Remediation, Controls and Policies after setting a filter; confirm the downloaded file contains the filtered rows, not just the visible page.
- Export the Audit CSV with an action/date filter; download PDF and CSV from `/reports`; download CSV and XLSX templates from `/import`; export SVG from `/phi-flow`.
- Identities CSV is deferred until the backend returns CSV for that route.

## Block 5 — Governance: PASS WITH BACKEND ISSUE

| Feature | Status | Notes |
|---|---|---|
| Controls server refusals | PASS | 403 responses now remain permission errors (not mislabeled as expired sessions); the analyst sees the backend message and request ID. Regression test covers the refusal path. |
| Policy document/evidence links | PASS | `documentUrl` and `evidenceRef` become links only for HTTPS exact-host `docs.google.com` / `drive.google.com` URLs with no userinfo or port; all links use `target="_blank" rel="noopener noreferrer"`. Invalid URLs remain plain text; create validates `documentUrl` before POST. |
| Policy library | PASS | Reads `policyLibraryUrl` from `/api/organization/settings`; live read returned 200 for admin, analyst and viewer. Settings errors are visible and invalid URLs never become links. |
| Audit filters and CSV | PASS | Action/entity/actor/date filters are sent to `GET /api/audit`; CSV export sends the active filters through `api.download()` with Bearer auth. |
| Audit integrity indicator | FAIL (backend data) | UI reflects `GET /api/audit/verify`. Live API returned `intact: false`, `firstBrokenId: 2` (125 checked on the latest probe). Backend request is logged in `BACKEND_REQUESTS.md`; frontend does not hide or alter the finding. |
| Reports PDF/CSV | PASS | `/reports` downloads `/api/reports/risk-assessment.pdf` and `.csv` through the authenticated API client; live endpoint checks returned 200 with non-empty files. |
| Authenticated download refresh | PASS | Binary download retries once after a 401 with the refreshed Bearer token; covered by a focused test. |
| Focused Governance tests | PASS | 57/57 across policy URL validation, policy/control flows, audit/report screens, and auth/download refresh. |
| Full frontend gates | PASS | `npm run lint`, `npm run build`, and `npm test` (332/332 across 25 files). |

**Test now in Chrome:**
- Open `/controls` as an analyst; verify an API permission refusal shows its message and request ID rather than “session ended.”
- Open `/policies`; confirm a Google Docs/Drive document opens in a new tab, unsafe URLs stay plain text, and the Policy library link is present for all roles.
- Open `/audit`; apply action/entity/date filters, export the filtered CSV, and check the integrity badge. It currently reports a backend chain failure at event 2.
- Open `/reports`; download both PDF and CSV and confirm each file opens.
