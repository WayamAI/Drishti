/**
 * Only same-origin, absolute paths may be used as a post-login redirect.
 * `//host/path` and `/\host/path` are browser-normalised into a protocol-
 * relative URL by `<Navigate>`/`useNavigate` on affected react-router
 * versions (CVE-2025-68470 / GHSA-wrjc-x8rr-h8h6), turning a same-site
 * redirect into an open redirect to an attacker-controlled host.
 */
export function sanitizeRedirectPath(path: unknown): string {
  if (typeof path !== "string") return "/";
  if (!path.startsWith("/") || path.startsWith("//") || path.startsWith("/\\")) return "/";
  return path;
}
