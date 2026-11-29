import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, type ReactNode } from "react";
import { AuthProvider } from "@/components/AuthProvider";
import { ThemeProvider } from "@/components/ThemeProvider";
import { useAuth } from "@/hooks/use-auth";
import Layout from "@/components/Layout";

const calls: Array<{ url: string; method: string }> = [];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  calls.length = 0;
  vi.stubEnv("VITE_API_BASE_URL", "http://api.test");
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    const method = init.method ?? "GET";
    calls.push({ url, method });
    if (url.endsWith("/api/auth/login")) {
      return json({ data: { token: "token", expiresIn: 3600, user: { id: 7, email: "admin@wayam.ai", role: "ADMIN", organizationId: 1 } } });
    }
    if (url.endsWith("/api/auth/refresh")) return json({ error: { message: "no session" } }, 401);
    if (url.includes("/api/threats/summary")) {
      return json({ data: { total: 0, open: 0, openCritical: 0, bySeverity: {}, byStatus: {} } });
    }
    if (url.includes("/api/notifications/unread-count")) return json({ data: { count: 1 } });
    if (url.includes("/api/notifications/read-all") || /\/api\/notifications\/\d+\/read/.test(url)) {
      return json({ data: { ok: true } });
    }
    if (url.includes("/api/notifications")) {
      return json({
        data: [{
          id: 5, type: "THREAT_NEW_HIGH_SEVERITY", title: "High severity threat",
          body: "A new threat was detected.", entityType: "Threat", entityId: 12,
          read: false, createdAt: "2026-11-29T10:00:00.000Z",
        }],
        meta: { page: 1, pageSize: 25, total: 1, totalPages: 1 },
      });
    }
    return json({ data: [] });
  }));
});

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

function SignedIn({ children }: { children: ReactNode }) {
  const { login, isAuthenticated, isInitializing } = useAuth();
  useEffect(() => {
    if (!isInitializing) void login("admin@wayam.ai", "pw");
  }, [login, isInitializing]);
  return <>{isAuthenticated ? children : <div>Signing in</div>}</>;
}

function Harness() {
  const location = useLocation();
  return (
    <>
      <div data-testid="current-location">{location.pathname}{location.search}</div>
      <Layout><div>Current screen</div></Layout>
    </>
  );
}

const wrap = (node: ReactNode) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}>
    <MemoryRouter>
      <ThemeProvider>
        <AuthProvider><SignedIn>{node}</SignedIn></AuthProvider>
      </ThemeProvider>
    </MemoryRouter>
  </QueryClientProvider>
);

describe("notifications bell", () => {
  it("loads alerts, marks one read and opens its related threat", async () => {
    render(wrap(<Harness />));
    const bell = await screen.findByRole("button", { name: "Notifications, 1 unread" });
    fireEvent.click(bell);

    fireEvent.click(await screen.findByRole("button", { name: /High severity threat/ }));
    await waitFor(() => expect(screen.getByTestId("current-location")).toHaveTextContent("/threats?open=12"));
    expect(calls.some(call => call.method === "POST" && call.url.endsWith("/api/notifications/5/read"))).toBe(true);
  });

  it("marks all unread alerts read from the drawer", async () => {
    render(wrap(<Harness />));
    fireEvent.click(await screen.findByRole("button", { name: "Notifications, 1 unread" }));
    fireEvent.click(await screen.findByRole("button", { name: "Mark all read" }));

    await waitFor(() => expect(calls.some(call => call.method === "POST" && call.url.endsWith("/api/notifications/read-all"))).toBe(true));
  });
});