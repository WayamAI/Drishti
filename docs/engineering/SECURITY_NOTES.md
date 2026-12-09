# Security Notes

## react-router open redirect (GHSA-wrjc-x8rr-h8h6 and related) — deferred

`npm audit --omit=dev` reports one remaining high-severity advisory: `react-router` /
`react-router-dom` 6.0.0–7.18.2 has an open-redirect bug where a path starting with
`//` or `/\` is resolved as a protocol-relative URL by `<Link>`, `useNavigate`, and
`redirect()`, sending the browser off-site instead of to the intended same-origin path.

**Fix available:** `react-router-dom@7.18.7` via `npm audit fix --force`. **Deferred**
until after the CEO demo — it is a breaking upgrade across a wide surface
(`Routes`/`Route`/`useNavigate`/`<Navigate>` are used throughout `src/pages` and
`src/components`) and is not worth the regression risk this close to the deadline.

**Mitigation applied now:** the only place this app passes a user-influenced value into
`<Navigate to=...>` is the post-login redirect in `src/pages/Login.tsx`. `ProtectedRoute`
(`src/components/ProtectedRoute.tsx`) stores the path the user was on when redirected to
`/login` as `location.state.from`; `Login.tsx` reads it back and navigates there after a
successful sign-in. That value is attacker-reachable (anyone can send a victim a link to
a protected route with a crafted path) and is exactly the shape the advisory affects.

`src/lib/safeRedirect.ts` (`sanitizeRedirectPath`) now gates that value before it reaches
`<Navigate>`: only a same-origin path starting with a single `/` is allowed; anything
starting with `//` or `/\`, any non-string, or any value that doesn't start with `/` at
all falls back to `/`. Covered by `src/test/safe-redirect.test.ts`.

This closes the one exploitable path in this app regardless of which version of
react-router is installed; the library upgrade remains the complete fix and should still
be scheduled post-demo.
