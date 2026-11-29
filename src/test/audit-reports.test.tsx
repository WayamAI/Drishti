import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, type ReactNode } from "react";
import { AuthProvider } from "@/components/AuthProvider";
import { useAuth } from "@/hooks/use-auth";
import AuditPage from "@/pages/Audit";
import Reports from "@/pages/Reports";

const ENTRY = {
  id: 8,
  action: "POLICY_CREATED",
  actor: { id: 7, email: "admin@wayam.ai" },
  entityType: "POLICY",
  entityId: 12,
  result: "SUCCESS",
  metadata: null,
  ip: "127.0.0.1",
  createdAt: "2026-11-29T10:00:00.000Z",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

let requests: Array<{ url: string; method: string; authorization: string | null }> = [];
let integrity = { intact: true, checked: 12, firstBrokenId: null as number | null };

beforeEach(() => {
  requests = [];
  integrity = { intact: true, checked: 12, firstBrokenId: null };
  vi.stubEnv("VITE_API_BASE_URL", "http://api.test");
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const authorization = new Headers(init?.headers).get("authorization");
    requests.push({ url, method, authorization });

    if (url.includes("/api/auth/login")) {
      return json({ data: { token: "test-token", expiresIn: 3600, user: { id: 7, email: "admin@wayam.ai", role: "ADMIN", organizationId: 1 } } });
    }
    if (url.includes("/api/auth/refresh")) return json({ error: { message: "no session" } }, 401);
    if (url.includes("/api/audit/verify")) return json({ data: integrity });
    if (url.includes("/api/audit") && url.includes("format=csv")) {
      return new Response("id,action\n8,POLICY_CREATED\n", {
        status: 200,
        headers: { "content-type": "text/csv", "content-disposition": "attachment; filename=\"audit.csv\"" },
      });
    }
    if (url.includes("/api/audit")) {
      return json({ data: [ENTRY], meta: { page: 1, pageSize: 25, total: 1, totalPages: 1 } });
    }
    if (url.includes("/api/reports/risk-assessment.pdf")) {
      return new Response("%PDF-report", { status: 200, headers: { "content-type": "application/pdf", "content-disposition": "attachment; filename=\"risk.pdf\"" } });
    }
    if (url.includes("/api/reports/risk-assessment.csv")) {
      return new Response("band,count\nHIGH,1\n", { status: 200, headers: { "content-type": "text/csv", "content-disposition": "attachment; filename=\"risk.csv\"" } });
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

function stubDownloadDom() {
  const originalCreate = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
  const originalRevoke = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
  const create = vi.fn((_blob: Blob) => "blob:test-download");
  const revoke = vi.fn();
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: create });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revoke });
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

  return {
    create,
    revoke,
    click,
    restore() {
      click.mockRestore();
      if (originalCreate) Object.defineProperty(URL, "createObjectURL", originalCreate);
      else Reflect.deleteProperty(URL, "createObjectURL");
      if (originalRevoke) Object.defineProperty(URL, "revokeObjectURL", originalRevoke);
      else Reflect.deleteProperty(URL, "revokeObjectURL");
    },
  };
}

describe("Audit Trail", () => {
  it("applies server filters and shows the integrity result", async () => {
    render(wrap(<AuditPage />));
    expect(await screen.findByText(/Integrity intact · 12 checked/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Filter by action"), { target: { value: "POLICY_CREATED" } });
    fireEvent.change(screen.getByLabelText("Filter by entity type"), { target: { value: "POLICY" } });
    fireEvent.change(screen.getByLabelText("Filter by entity ID"), { target: { value: "12" } });
    fireEvent.change(screen.getByLabelText("Filter by actor user ID"), { target: { value: "7" } });
    fireEvent.change(screen.getByLabelText("Filter from date"), { target: { value: "2026-11-01" } });
    fireEvent.change(screen.getByLabelText("Filter to date"), { target: { value: "2026-11-30" } });

    await waitFor(() => {
      const request = requests
        .filter(item => new URL(item.url).pathname === "/api/audit" && !new URL(item.url).searchParams.has("format"))
        .at(-1);
      expect(request).toBeDefined();
      const query = new URL(request!.url).searchParams;
      expect(query.get("action")).toBe("POLICY_CREATED");
      expect(query.get("entityType")).toBe("POLICY");
      expect(query.get("entityId")).toBe("12");
      expect(query.get("actorUserId")).toBe("7");
      expect(query.get("from")).toBe("2026-11-01");
      expect(query.get("to")).toBe("2026-11-30");
    });
  });

  it("shows a broken-chain indicator from the API", async () => {
    integrity = { intact: false, checked: 9, firstBrokenId: 4 };
    render(wrap(<AuditPage />));
    expect(await screen.findByText("Integrity failure at event 4")).toBeInTheDocument();
  });

  it("downloads CSV with the current server filters and Bearer authorization", async () => {
    const downloadDom = stubDownloadDom();
    try {
      render(wrap(<AuditPage />));
      fireEvent.change(await screen.findByLabelText("Filter by action"), { target: { value: "POLICY_CREATED" } });
      fireEvent.click(await screen.findByRole("button", { name: "Export CSV" }));

      await waitFor(() => {
        const request = requests.find(item => new URL(item.url).searchParams.get("format") === "csv");
        expect(request).toBeDefined();
        expect(new URL(request!.url).searchParams.get("action")).toBe("POLICY_CREATED");
        expect(request!.authorization).toBe("Bearer test-token");
      });
      expect(downloadDom.create).toHaveBeenCalledOnce();
      expect(downloadDom.click).toHaveBeenCalledOnce();
      expect(downloadDom.revoke).toHaveBeenCalledOnce();
    } finally {
      downloadDom.restore();
    }
  });
});

describe("Reports downloads", () => {
  it("fetches both backend report formats through the API client", async () => {
    const downloadDom = stubDownloadDom();
    try {
      render(wrap(<Reports />));
      fireEvent.click(await screen.findByRole("button", { name: "Download PDF" }));
      await waitFor(() => expect(requests.some(item => item.url.includes("/api/reports/risk-assessment.pdf"))).toBe(true));
      await screen.findByRole("button", { name: "Download PDF" });

      fireEvent.click(screen.getByRole("button", { name: "Download CSV" }));
      await waitFor(() => expect(requests.some(item => item.url.includes("/api/reports/risk-assessment.csv"))).toBe(true));
      await screen.findByRole("button", { name: "Download CSV" });

      const reportRequests = requests.filter(item => item.url.includes("/api/reports/risk-assessment."));
      expect(reportRequests).toHaveLength(2);
      expect(reportRequests.every(item => item.authorization === "Bearer test-token")).toBe(true);
      expect(downloadDom.create).toHaveBeenCalledTimes(2);
      expect(downloadDom.click).toHaveBeenCalledTimes(2);
      expect(downloadDom.revoke).toHaveBeenCalledTimes(2);
    } finally {
      downloadDom.restore();
    }
  });
});