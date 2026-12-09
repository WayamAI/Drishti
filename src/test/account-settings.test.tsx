import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, type ReactNode } from "react";
import { AuthProvider } from "@/components/AuthProvider";
import { ThemeProvider } from "@/components/ThemeProvider";
import { useAuth } from "@/hooks/use-auth";
import Settings from "@/pages/Settings";

const calls: Array<{ url: string; method: string; body: Record<string, unknown> | undefined }> = [];
let role = "ADMIN";
let memberMfaEnabled = false;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  calls.length = 0;
  role = "ADMIN";
  memberMfaEnabled = false;
  vi.stubEnv("VITE_API_BASE_URL", "http://api.test");
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    const method = init.method ?? "GET";
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    if (method !== "GET") calls.push({ url, method, body });
    if (url.endsWith("/api/auth/login")) {
      return json({ data: { token: "token", expiresIn: 3600, user: { id: 1, email: "admin@wayam.ai", role, organizationId: 1 } } });
    }
    if (url.endsWith("/api/auth/refresh")) return json({ error: { message: "no session" } }, 401);
    if (url.endsWith("/api/auth/me")) return json({ data: { id: 1, email: "admin@wayam.ai", role, organizationId: 1 } });
    if (url.endsWith("/api/auth/sessions")) return json({ data: [
      { id: 1, current: true, createdAt: "2026-11-01T00:00:00Z", expiresAt: "2027-01-01T00:00:00Z" },
      { id: 2, current: false, createdAt: "2026-11-02T00:00:00Z", expiresAt: "2027-01-02T00:00:00Z" },
    ] });
    if (url.endsWith("/api/organization")) {
      return json({ data: { id: 1, name: "Meridian Health System", slug: "meridian", createdAt: "2025-01-01T00:00:00Z", counts: {}, yourRole: role } });
    }
    if (url.endsWith("/api/members")) return json({ data: [{ userId: 1, email: "admin@wayam.ai", role: "ADMIN", active: true, mfaEnabled: memberMfaEnabled, memberSince: "2025-01-01T00:00:00Z" }] });
    if (url.endsWith("/api/auth/mfa/enroll")) return json({ data: { secret: "synthetic-mfa-secret", qrCodeDataUrl: "data:image/png;base64,c3ludGhldGlj" } });
    if (url.endsWith("/api/auth/mfa/confirm")) return json({ data: { recoveryCodes: ["SYNTHETIC-CODE-1", "SYNTHETIC-CODE-2"] } });
    return json({ data: { ok: true } });
  }));
});

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

function SignIn({ children }: { children: ReactNode }) {
  const { login, isAuthenticated, isInitializing } = useAuth();
  useEffect(() => {
    if (!isInitializing) void login("admin@wayam.ai", "pw");
  }, [login, isInitializing]);
  return <>{isAuthenticated ? children : <div>Signing in</div>}</>;
}

const wrap = (node: ReactNode) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}>
    <MemoryRouter>
      <ThemeProvider><AuthProvider><SignIn>{node}</SignIn></AuthProvider></ThemeProvider>
    </MemoryRouter>
  </QueryClientProvider>
);

describe("My account settings", () => {
  it("changes the password with the current and new values", async () => {
    render(wrap(<Settings />));
    fireEvent.change(await screen.findByLabelText("Current password"), { target: { value: "old-password" } });
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "new-long-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));

    await waitFor(() => expect(calls.some(call => call.url.endsWith("/api/auth/change-password") && call.body?.currentPassword === "old-password" && call.body?.newPassword === "new-long-password")).toBe(true));
  });

  it("enrolls MFA, verifies a code and shows recovery codes only until closed", async () => {
    render(wrap(<Settings />));
    fireEvent.click(await screen.findByRole("button", { name: "Set up authenticator" }));
    expect(await screen.findByRole("img", { name: "Authenticator setup QR code" })).toHaveAttribute("src", expect.stringContaining("data:image/png"));
    fireEvent.change(screen.getByLabelText("Authenticator code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and enable" }));

    expect(await screen.findByText("SYNTHETIC-CODE-1")).toBeInTheDocument();
    expect(calls.some(call => call.url.endsWith("/api/auth/mfa/confirm") && call.body?.code === "123456")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByText("SYNTHETIC-CODE-1")).not.toBeInTheDocument());
  });

  it("lists sessions and revokes other devices only after confirmation", async () => {
    render(wrap(<Settings />));
    expect(await screen.findByText("Session 1")).toBeInTheDocument();
    expect(screen.getByText("This device")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sign out other devices" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => expect(calls.some(call => call.method === "POST" && call.url.endsWith("/api/auth/sessions/revoke-others"))).toBe(true));
  });

  it("does not invent MFA status for roles whose member record is unavailable", async () => {
    role = "VIEWER";
    render(wrap(<Settings />));
    expect(await screen.findByText("Unavailable")).toBeInTheDocument();
    expect(screen.getByText(/API does not expose MFA status/)).toBeInTheDocument();
    expect(calls.some(call => call.url.endsWith("/api/members"))).toBe(false);
  });
});