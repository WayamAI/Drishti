import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, type ReactNode } from "react";
import { AuthProvider } from "@/components/AuthProvider";
import { useAuth } from "@/hooks/use-auth";
import Users from "@/pages/Users";

const calls: Array<{ url: string; method: string; body: Record<string, unknown> | undefined }> = [];
let role = "ADMIN";
let apiKeys: Array<{ id: number; name: string; scope: string; lastUsedAt: string | null; revokedAt: string | null; createdAt: string }> = [];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const MEMBERS = [
  { userId: 1, email: "admin@wayam.ai", role: "ADMIN", active: true, mfaEnabled: true, memberSince: "2025-01-01T00:00:00.000Z" },
  { userId: 2, email: "analyst@wayam.ai", role: "ANALYST", active: true, mfaEnabled: false, memberSince: "2025-02-01T00:00:00.000Z" },
  { userId: 3, email: "former.viewer@wayam.ai", role: "VIEWER", active: false, mfaEnabled: false, memberSince: "2025-03-01T00:00:00.000Z" },
];

beforeEach(() => {
  calls.length = 0;
  role = "ADMIN";
  apiKeys = [];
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
    if (url.includes("/api/identities")) return json({ data: [], meta: { page: 1, pageSize: 25, total: 0, totalPages: 1 } });
    if (url.includes("/api/organization/members")) return json({ data: MEMBERS });
    if (url.endsWith("/api/organization")) {
      return json({ data: { id: 1, name: "Meridian Health System", slug: "meridian", createdAt: "2025-01-01T00:00:00Z", counts: { assets: 8 }, yourRole: role } });
    }
    if (url.endsWith("/api/members")) return json({ data: MEMBERS });
    if (url.includes("/api/members/invites")) return json({ data: { id: 9, email: body.email, role: body.role, expiresAt: "2026-12-01T00:00:00Z" } }, 201);
    if (url.includes("/api/members/")) return json({ data: { ok: true } });
    if (url.endsWith("/api/api-keys")) {
      if (method === "POST") {
        apiKeys = [{ id: 4, name: body.name, scope: "import", lastUsedAt: null, revokedAt: null, createdAt: "2026-11-29T00:00:00Z" }];
        return json({ data: { id: 4, name: body.name, secret: "test-secret-once", createdAt: "2026-11-29T00:00:00Z" } }, 201);
      }
      return json({ data: apiKeys });
    }
    if (url.includes("/api/api-keys/")) {
      apiKeys = apiKeys.map(key => ({ ...key, revokedAt: "2026-11-29T00:01:00Z" }));
      return json({ data: { ok: true } });
    }
    return json({ data: [] });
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
    <MemoryRouter><AuthProvider><SignIn>{node}</SignIn></AuthProvider></MemoryRouter>
  </QueryClientProvider>
);

describe("admin member controls", () => {
  it("locks role changes and deactivation for the last active admin", async () => {
    render(wrap(<Users />));
    expect(await screen.findByText("Last active admin")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Role for admin@wayam.ai" })).toBeDisabled();
    const actions = screen.getAllByRole("button", { name: "Deactivate" });
    expect(actions[0]).toBeDisabled();
  });

  it("invites a member with the chosen role and changes a non-final member role", async () => {
    render(wrap(<Users />));
    fireEvent.change(await screen.findByRole("combobox", { name: "Role for analyst@wayam.ai" }), { target: { value: "VIEWER" } });
    await waitFor(() => expect(calls.some(call => call.method === "PATCH" && call.url.endsWith("/api/members/2/role") && call.body?.role === "VIEWER")).toBe(true));

    fireEvent.click(screen.getByRole("button", { name: "Invite member" }));
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "new.member@example.com" } });
    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "ANALYST" } });
    fireEvent.click(screen.getByRole("button", { name: "Send invite" }));
    await waitFor(() => expect(calls.some(call => call.method === "POST" && call.url.endsWith("/api/members/invites") && call.body?.email === "new.member@example.com" && call.body?.role === "ANALYST")).toBe(true));
  });

  it("deactivates and reactivates members through the dedicated endpoints", async () => {
    render(wrap(<Users />));
    await screen.findByText("analyst@wayam.ai");
    const analystRow = screen.getByText("analyst@wayam.ai").closest("li");
    fireEvent.click(analystRow!.querySelector("button")!);
    fireEvent.click(screen.getAllByRole("button", { name: "Deactivate" }).at(-1)!);
    await waitFor(() => expect(calls.some(call => call.method === "POST" && call.url.endsWith("/api/members/2/deactivate"))).toBe(true));

    const formerViewer = screen.getByText("former.viewer@wayam.ai").closest("li");
    fireEvent.click(formerViewer!.querySelector("button")!);
    await waitFor(() => expect(calls.some(call => call.method === "POST" && call.url.endsWith("/api/members/3/reactivate"))).toBe(true));
  });

  it("shows a created API key once and clears it when the one-time dialog closes", async () => {
    render(wrap(<Users />));
    fireEvent.change(await screen.findByPlaceholderText("Nightly asset import"), { target: { value: "Nightly importer" } });
    fireEvent.click(screen.getByRole("button", { name: "Create API key" }));

    expect(await screen.findByTestId("created-api-key-secret")).toHaveTextContent("test-secret-once");
    expect(calls.some(call => call.method === "POST" && call.url.endsWith("/api/api-keys") && call.body?.name === "Nightly importer")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByTestId("created-api-key-secret")).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Revoke" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(calls.some(call => call.method === "POST" && call.url.endsWith("/api/api-keys/4/revoke"))).toBe(true));
  });

  it("hides member-management and API-key actions from an analyst", async () => {
    role = "ANALYST";
    render(wrap(<Users />));
    await screen.findByRole("heading", { name: "Drishti members" });

    expect(screen.queryByRole("button", { name: "Invite member" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create API key" })).not.toBeInTheDocument();
    expect(screen.queryByText("API keys")).not.toBeInTheDocument();
  });

  it("hides admin actions from a viewer", async () => {
    role = "VIEWER";
    render(wrap(<Users />));
    await screen.findByRole("heading", { name: "Drishti members" });
    expect(screen.queryByRole("button", { name: "Invite member" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create API key" })).not.toBeInTheDocument();
  });
});