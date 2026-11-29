import { describe, it, expect, beforeAll, vi } from "vitest";
import { render, screen, waitFor, renderHook, act, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { execSync, spawn } from "node:child_process";
import { useEffect, useState, type ReactNode } from "react";
import { MemoryRouter, Navigate, Route, Routes, useSearchParams } from "react-router-dom";
import { AuthProvider } from "@/components/AuthProvider";
import { useAuth } from "@/hooks/use-auth";
import ProtectedRoute from "@/components/ProtectedRoute";
import { api, setAuthTokenGetter } from "@/lib/apiClient";
import { useAssets } from "@/hooks/useAssets";
import { useRisks, useRiskMatrix } from "@/hooks/useRisks";
import { toMatrixRisks } from "@/lib/mappers";
import { DataState } from "@/components/DataState";
import { listAsQuery } from "@/lib/listQuery";
import Access from "@/pages/Access";
import Assets from "@/pages/Assets";
import PhiFlow from "@/pages/PhiFlow";
import PhiInventory from "@/pages/PhiInventory";
import Remediation from "@/pages/Remediation";
import Risks from "@/pages/Risks";
import Dashboard from "@/pages/Dashboard";
import Threats from "@/pages/Threats";
import Vendors from "@/pages/Vendors";

/**
 * Integration checks against a running backend. No mocks: real fetch, real
 * JWT, real Postgres behind it. Skipped (not failed) when the API is down, so
 * the suite still passes on a machine that only has the frontend.
 *
 * Credentials come from the environment, never from the repo:
 *   DEMO_USER_PASSWORD=... npx vitest run src/test/live-backend.test.tsx
 */

const API = process.env.VITE_API_BASE_URL ?? "http://localhost:4000";
const EMAIL = process.env.DEMO_USER_EMAIL ?? "admin@drishti.ai";
const PASSWORD = process.env.DEMO_USER_PASSWORD ?? "";
const BACKEND_DIR = process.env.BACKEND_DIR ?? "";

let backendUp = false;
let token: string | null = null;

/** The exact header apiClient produced, captured by wrapping fetch. */
let lastAuthHeader: string | null = null;

const wrapper = ({ children }: { children: ReactNode }) => {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
};

const health = async () => {
  try {
    const r = await fetch(`${API}/health`);
    return r.ok;
  } catch {
    return false;
  }
};

beforeAll(async () => {
  process.env.VITE_API_BASE_URL ??= API;
  backendUp = await health();
  if (!backendUp || !PASSWORD) return;

  const realFetch = globalThis.fetch;
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const h = new Headers(init?.headers);
    lastAuthHeader = h.get("authorization");
    return realFetch(input, init);
  }) as typeof fetch;

  const res = await api.post<{ token: string; user: { email: string; role: string } }>(
    "/api/auth/login", { email: EMAIL, password: PASSWORD },
  );
  token = res.token;
  setAuthTokenGetter(() => token);
}, 30_000);

/**
 * Pages read the session to decide which write actions to offer, so they
 * need a real one.
 *
 * These log in *through* AuthProvider rather than installing a token
 * around it. The provider owns the token getter, so any attempt to set one
 * beside it is a race the provider wins on its next render — and a test
 * that passes by winning a race is a test that will fail later for reasons
 * nobody can reproduce. Signing in properly is also what the product does.
 */
function LiveSession({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void auth.login(EMAIL, PASSWORD).then(() => { if (!cancelled) setReady(true); });
    return () => { cancelled = true; };
    // Once, on mount.
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  return ready ? <>{children}</> : <div data-testid="signing-in" />;
}

const renderPage = (node: ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } })}>
      <MemoryRouter>
        <AuthProvider><LiveSession>{node}</LiveSession></AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );

const live = (name: string, fn: () => Promise<void> | void, timeout?: number) =>
  it(name, async () => {
    if (!backendUp) { console.warn(`[skip] backend not reachable at ${API}`); return; }
    if (!PASSWORD) { console.warn("[skip] DEMO_USER_PASSWORD not set"); return; }
    // Tests that log out leave the getter cleared; restore it so order is irrelevant.
    setAuthTokenGetter(() => token);
    await fn();
  }, timeout);

describe("live backend: bearer auth", () => {
  live("login returns a token and apiClient attaches it as a Bearer header", async () => {
    expect(token).toBeTruthy();
    expect(token!.split(".")).toHaveLength(3);          // a real JWT, not a stub

    lastAuthHeader = null;
    await api.get("/api/auth/me");
    expect(lastAuthHeader).toBe(`Bearer ${token}`);
  });

  live("useAssets() returns real seeded data through the hook", async () => {
    const { result } = renderHook(() => useAssets(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false), { timeout: 10_000 });

    expect(result.current.isError).toBe(false);
    expect(Array.isArray(result.current.data)).toBe(true);
    expect(result.current.data!.length).toBeGreaterThan(0);
    // Real rows, not an empty envelope.
    expect(result.current.data![0]).toHaveProperty("name");
    console.info(`[live] useAssets -> ${result.current.data!.length} assets, first: ${result.current.data![0].name}`);
  }, 20_000);

  live("a request without the token is rejected by the server", async () => {
    setAuthTokenGetter(() => null);
    await expect(api.get("/api/assets")).rejects.toMatchObject({ status: 401 });
    setAuthTokenGetter(() => token);
  });
});

describe("live backend: killed mid-session", () => {
  live("shows reconnecting over stale data, then recovers when the API returns", async () => {
    if (!BACKEND_DIR) { console.warn("[skip] BACKEND_DIR not set"); return; }

    function Probe() {
      // Fast heartbeat so the outage is observed in test time, not demo time.
      const query = useAssets({}, { pollIntervalMs: 1000, reconnectIntervalMs: 1000, retry: 0 });
      return (
        <DataState query={listAsQuery(query)} height={200}>
          {assets => <div data-testid="count">{(assets as unknown[]).length} assets</div>}
        </DataState>
      );
    }

    render(<Probe />, { wrapper });
    await waitFor(() => expect(screen.getByTestId("count")).toBeInTheDocument(), { timeout: 10_000 });
    const loaded = screen.getByTestId("count").textContent;
    expect(loaded).toMatch(/\d+ assets/);

    // --- kill the real process -------------------------------------------
    const pid = execSync("lsof -ti:4000 || true").toString().trim().split("\n")[0];
    expect(pid, "expected something listening on :4000").toBeTruthy();
    execSync(`kill ${pid}`);
    await waitFor(async () => expect(await health()).toBe(false), { timeout: 15_000 });

    // Reconnecting notice, last good data still on screen, not a hard error.
    await waitFor(
      () => expect(screen.getByText(/Lost connection to the backend/)).toBeInTheDocument(),
      { timeout: 30_000 },
    );
    expect(screen.getByTestId("count").textContent).toBe(loaded);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // --- bring it back ----------------------------------------------------
    const child = spawn("npm", ["run", "dev"], {
      cwd: BACKEND_DIR, detached: true, stdio: "ignore", env: process.env,
    });
    child.unref();
    await waitFor(async () => expect(await health()).toBe(true), { timeout: 60_000 });

    await waitFor(
      () => expect(screen.queryByText(/Lost connection to the backend/)).not.toBeInTheDocument(),
      { timeout: 30_000 },
    );
    expect(screen.getByTestId("count").textContent).toMatch(/\d+ assets/);
  }, 150_000);
});

describe("live backend: session lifecycle", () => {
  /** Minimal app: a protected page plus the login page, same guard as production. */
  function LoginStub() {
    const { isAuthenticated, isInitializing } = useAuth();
    if (!isInitializing && isAuthenticated) return <Navigate to="/" replace />;
    return <div data-testid="login">Sign in</div>;
  }

  function Harness({ onReady }: { onReady: (auth: ReturnType<typeof useAuth>) => void }) {
    const auth = useAuth();
    useEffect(() => { onReady(auth); }, [auth, onReady]);
    return (
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<ProtectedRoute><div data-testid="page">Dashboard</div></ProtectedRoute>} />
          {/* Mirrors Login.tsx: an authenticated visit to /login bounces back. */}
          <Route path="/login" element={<LoginStub />} />
        </Routes>
      </MemoryRouter>
    );
  }

  live("a reload lands cleanly on login, because the token lived only in memory", async () => {
    let auth!: ReturnType<typeof useAuth>;
    const capture = (a: ReturnType<typeof useAuth>) => { auth = a; };
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");

    const view = render(<AuthProvider><Harness onReady={capture} /></AuthProvider>);

    // Logged out to begin with: the guard sends us to login.
    await waitFor(() => expect(screen.getByTestId("login")).toBeInTheDocument());

    // Sign in for real against the API (no form; this is the same call the form makes).
    await act(async () => {
      const res = await auth.login(EMAIL, PASSWORD);
      expect(res.ok).toBe(true);
    });
    await waitFor(() => expect(screen.getByTestId("page")).toBeInTheDocument());

    // Nothing was persisted anywhere. Spying on the prototype catches a write
    // to any key in either store, not just the one we would have guessed.
    expect(setItemSpy).not.toHaveBeenCalled();

    // A reload = the provider mounts fresh. In-memory token is gone.
    view.unmount();
    render(<AuthProvider><Harness onReady={capture} /></AuthProvider>);

    await waitFor(() => expect(screen.getByTestId("login")).toBeInTheDocument());
    expect(screen.queryByTestId("page")).not.toBeInTheDocument();   // no half-authenticated shell
  }, 30_000);

  live("logout drops the session immediately, and going back does not restore it", async () => {
    let auth!: ReturnType<typeof useAuth>;
    const capture = (a: ReturnType<typeof useAuth>) => { auth = a; };

    render(<AuthProvider><Harness onReady={capture} /></AuthProvider>);
    await act(async () => { await auth.login(EMAIL, PASSWORD); });
    await waitFor(() => expect(screen.getByTestId("page")).toBeInTheDocument());

    await act(async () => { auth.logout(); });
    await waitFor(() => expect(screen.getByTestId("login")).toBeInTheDocument());
    expect(auth.isAuthenticated).toBe(false);

    // Browser-back re-renders the guard, which re-reads live auth state.
    await act(async () => { window.history.back(); });
    expect(screen.queryByTestId("page")).not.toBeInTheDocument();
    expect(screen.getByTestId("login")).toBeInTheDocument();

    // And the dropped token really is gone: requests are rejected again.
    await expect(api.get("/api/assets")).rejects.toMatchObject({ status: 401 });
  }, 30_000);
});

describe("live backend: risk bands", () => {
  live("matrix data carries the seeded LOW..EXTREME spread, not one clustered band", async () => {
    const { result } = renderHook(() => useRiskMatrix(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false), { timeout: 10_000 });
    expect(result.current.isError).toBe(false);

    const bands = (result.current.data ?? []).map(r => r.band);
    const distinct = new Set(bands);
    console.info(`[live] risk bands: ${JSON.stringify(
      Object.fromEntries([...distinct].map(b => [b, bands.filter(x => x === b).length])))}`);

    expect(bands.length).toBeGreaterThan(0);
    // The point of the change: more than one band, and the band the matrix
    // previously could not express is present.
    expect(distinct.size).toBeGreaterThanOrEqual(4);
    expect(distinct).toContain("extreme");
    expect(distinct).toContain("low");
  }, 20_000);

  live("every band shown comes from the API, never re-derived from L x I", async () => {
    const raw = await api.get<Array<{ id: number; likelihood: number; impact: number; band: string }>>("/api/risks");
    const mapped = toMatrixRisks(raw as never);

    // At least one row where L x I banding would have disagreed — proving the
    // matrix is not quietly recomputing.
    const lxiBand = (L: number, I: number) => {
      const s = L * I;
      return s >= 15 ? "critical" : s >= 10 ? "high" : s >= 5 ? "moderate" : "low";
    };
    const disagreements = raw.filter((r, i) =>
      mapped[i].band !== lxiBand(r.likelihood, r.impact));
    console.info(`[live] rows where API band != L x I band: ${disagreements.length}/${raw.length}`);
    expect(disagreements.length).toBeGreaterThan(0);

    raw.forEach((r, i) => expect(mapped[i].band).toBe(r.band.toLowerCase()));
  }, 20_000);
});

describe("live backend: wired pages render real data", () => {

  live("F1 · Asset Inventory opens a drawer from a real asset row", async () => {
    const assets = await api.get<Array<{ id: number; name: string }>>("/api/assets");
    expect(assets.length).toBeGreaterThan(0);
    const first = assets[0]!;

    renderPage(<Assets />);
    await waitFor(() => expect(screen.getByText(first.name)).toBeInTheDocument(), { timeout: 15_000 });
    fireEvent.click(screen.getByTestId(`row-${first.id}`));

    await waitFor(() => expect(screen.getByRole("tab", { name: /Overview/ })).toBeInTheDocument(), { timeout: 15_000 });
    expect(screen.getByRole("tab", { name: /PHI/ })).toBeInTheDocument();
  }, 30_000);

  live("F3 · PHI Inventory renders real categories, systems and volumes", async () => {
    const categories = await api.get<Array<{ name: string; recordsHeld: number }>>("/api/phi-inventory");
    const first = categories[0]!;
    renderPage(<PhiInventory />);
    await waitFor(() => expect(screen.getAllByText(first.name).length).toBeGreaterThan(0), { timeout: 15_000 });
    expect(screen.getByText(first.recordsHeld.toLocaleString("en-US"))).toBeInTheDocument();
    console.info(`[live] PhiInventory rendered ${categories.length} categories`);
  }, 30_000);

  live("F4 · PHI Flow draws the seeded systems and derives its summary", async () => {
    renderPage(<PhiFlow />);
    await waitFor(() => expect(screen.getByText("Epic EHR Core")).toBeInTheDocument(), { timeout: 15_000 });

    // Nodes came from the API, not the old hardcoded list: assert against a
    // name taken from the live response rather than one we remember.
    const flows = await api.get<Array<{ source: string; target: string }>>("/api/dataflows");
    const anyTarget = flows.find(f => f.target !== "Epic EHR Core")!.target;
    expect(screen.getAllByText(anyTarget).length).toBeGreaterThan(0);
    expect(screen.getByText(`${flows.length} flows monitored`)).toBeInTheDocument();
    console.info(`[live] PhiFlow rendered ${flows.length} flows`);
  }, 30_000);

  live("F4 · PHI Flow marks unencrypted ribbons red, exports SVG and prefills remediation", async () => {
    const flows = await api.get<Array<{ source: string; target: string; phiType: string; encrypted: boolean }>>("/api/dataflows");
    const violation = flows.find(flow => !flow.encrypted);
    expect(violation, "the seeded demo needs an unencrypted flow").toBeDefined();

    const originalCreate = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
    const originalRevoke = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
    const createObjectURL = vi.fn((_blob: Blob | MediaSource) => "blob:phi-flow");
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    function RemediationProbe() {
      const [params] = useSearchParams();
      return <div data-testid="remediation-prefill">{["new", "new.source", "new.title"].map(key => params.get(key)).join("|")}</div>;
    }

    try {
      render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } })}>
          <MemoryRouter initialEntries={["/phi-flow"]}>
            <AuthProvider>
              <LiveSession>
                <Routes>
                  <Route path="/phi-flow" element={<PhiFlow />} />
                  <Route path="/remediation" element={<RemediationProbe />} />
                </Routes>
              </LiveSession>
            </AuthProvider>
          </MemoryRouter>
        </QueryClientProvider>,
      );

      const ribbons = await screen.findAllByRole("button", { name: /unencrypted in transit/ });
      const ribbon = ribbons.find(element =>
        element.getAttribute("aria-label")?.startsWith(`${violation!.source} to ${violation!.target}`),
      );
      expect(ribbon).toBeDefined();
      expect(ribbon).toHaveAttribute("fill", "var(--sem-severity-critical)");
      fireEvent.click(ribbon);
      expect(await screen.findByRole("button", { name: "Raise remediation" })).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Export" }));
      expect(createObjectURL).toHaveBeenCalledOnce();
      const [svgBlob] = createObjectURL.mock.calls[0];
      expect((svgBlob as Blob).type).toBe("image/svg+xml;charset=utf-8");
      const svgText = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(svgBlob as Blob);
      });
      expect(svgText).toContain("<svg");
      expect(anchorClick).toHaveBeenCalledOnce();
      expect(revokeObjectURL).toHaveBeenCalledOnce();

      fireEvent.click(screen.getByRole("button", { name: "Raise remediation" }));
      const prefill = await screen.findByTestId("remediation-prefill");
      expect(prefill.textContent).toContain("1|CONTROL|");
      expect(prefill.textContent).toContain(`Encrypt ${violation!.phiType} in transit: ${violation!.source} → ${violation!.target}`);
    } finally {
      anchorClick.mockRestore();
      if (originalCreate) Object.defineProperty(URL, "createObjectURL", originalCreate);
      else Reflect.deleteProperty(URL, "createObjectURL");
      if (originalRevoke) Object.defineProperty(URL, "revokeObjectURL", originalRevoke);
      else Reflect.deleteProperty(URL, "revokeObjectURL");
    }
  }, 30_000);

  live("F5 · Risk Register renders API bands including EXTREME", async () => {
    renderPage(<Risks />);
    await waitFor(() => expect(screen.getAllByText("Billing Engine DB").length).toBeGreaterThan(0), { timeout: 15_000 });

    // "Extreme" now appears twice — the matrix legend and the band filter
    // chip — so assert presence rather than uniqueness.
    expect(screen.getAllByText("Extreme").length).toBeGreaterThan(0);
    expect(screen.getAllByText("EXTREME").length).toBeGreaterThan(0);

    // The explanation that the band weighs more than the grid's two axes
    // lives in the row drawer, not the list — open it to check for real.
    // "Billing Engine DB" also appears inside the matrix overflow list, so
    // target the match whose nearest table row is the clickable one.
    const nameMatch = screen.getAllByText("Billing Engine DB")
      .find(el => el.closest('tr[data-testid^="row-"]'));
    expect(nameMatch).toBeDefined();
    fireEvent.click(nameMatch!.closest('tr[data-testid^="row-"]')!);
    await waitFor(
      () => expect(screen.getByText(/The grid position shows likelihood × impact only/)).toBeInTheDocument(),
      { timeout: 15_000 },
    );
    console.info("[live] Risks rendered with API-scored bands");
  }, 30_000);

  live("F6 · Dashboard summary cards compute from the three endpoints", async () => {
    const [assets, flows] = await Promise.all([
      api.get<unknown[]>("/api/assets"),
      api.get<Array<{ recordsPerDay: number }>>("/api/dataflows"),
    ]);
    const phiPerDay = flows.reduce((s, f) => s + f.recordsPerDay, 0);

    renderPage(<Dashboard />);
    await waitFor(() => expect(screen.getByText("Assets monitored")).toBeInTheDocument(), { timeout: 15_000 });

    await waitFor(() => expect(screen.getByText(String(assets.length))).toBeInTheDocument(), { timeout: 15_000 });
    // Flows resolve on their own clock; wait for that card rather than assuming
    // it landed with the assets one.
    await waitFor(
      () => expect(screen.getByText(phiPerDay.toLocaleString())).toBeInTheDocument(),
      { timeout: 15_000 },
    );
    console.info(`[live] Dashboard: ${assets.length} assets, ${phiPerDay.toLocaleString()} PHI records/day`);
  }, 30_000);
});

describe("live backend: vendor risk", () => {
  live("Vendor page renders the seeded vendors and leads with the BAA gap", async () => {
    // `risk` is null for any vendor the engine has not scored — every vendor
    // created by CSV import is one. The page must survive them, so the live
    // check has to allow for them too.
    const raw = await api.get<Array<{ name: string; baaStatus: string; risk: { band: string } | null }>>("/api/vendors");
    expect(raw.length).toBeGreaterThan(0);

    renderPage(<Vendors />);

    await waitFor(() => expect(screen.getByText(raw[0].name)).toBeInTheDocument(), { timeout: 15_000 });

    // Every seeded vendor reaches the table.
    raw.forEach(v => expect(screen.getAllByText(v.name).length).toBeGreaterThan(0));

    // The compliance gap is surfaced, not buried, whenever one exists.
    const nonCompliant = raw.filter(v => v.baaStatus !== "SIGNED");
    if (nonCompliant.length) {
      await waitFor(() => expect(screen.getByText(/BAA gap:/)).toBeInTheDocument(), { timeout: 15_000 });
    }

    console.info(`[live] vendors: ${raw.length}, without valid BAA: ${nonCompliant.length}, ` +
      `bands: ${JSON.stringify([...new Set(raw.map(v => v.risk?.band ?? "UNSCORED"))])}`);
  }, 30_000);
});

describe("live backend: operations", () => {
  live("F7 · Access Review shows live flags and action controls without changing the grant", async () => {
    const grants = await api.get<Array<{ id: number; identityName: string; flags: string[]; level: string }>>("/api/access");
    const grant = grants.find(item => item.flags.length > 0);
    expect(grant, "Meridian demo data should include a flagged access grant").toBeDefined();

    renderPage(<Access />);
    await waitFor(() => expect(screen.getAllByText(grant!.identityName).length).toBeGreaterThan(0), { timeout: 15_000 });
    const flagLabels: Record<string, string> = {
      STALE: "Stale", NEVER_USED: "Never used", NO_MFA: "No MFA",
      INACTIVE_IDENTITY: "Inactive identity", EXCESSIVE_LEVEL: "Excessive level",
    };
    for (const flag of grant!.flags) {
      expect(screen.getAllByText(flagLabels[flag]).length).toBeGreaterThan(0);
    }

    fireEvent.click(screen.getByTestId(`row-${grant!.id}`));
    expect(await screen.findByRole("button", { name: "Mark reviewed" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Revoke" })).toBeInTheDocument();
    if (grant!.level !== "READ") expect(screen.getByLabelText("Access level")).toBeInTheDocument();
  }, 30_000);

  live("F7 · Threat actions match allowedTransitions and open a prefilled remediation", async () => {
    const threats = await api.get<Array<{ id: number; title: string; status: string }>>("/api/threats");
    const threat = threats.find(item => item.status !== "RESOLVED" && item.status !== "FALSE_POSITIVE");
    expect(threat, "Meridian demo data should include an actionable threat").toBeDefined();
    const detail = await api.get<{ id: number; title: string; status: string; allowedTransitions: string[] }>(`/api/threats/${threat!.id}`);
    expect(detail.allowedTransitions.length).toBeGreaterThan(0);

    const statusLabels: Record<string, string> = {
      OPEN: "Open", INVESTIGATING: "Investigating", RESOLVED: "Resolved", FALSE_POSITIVE: "False positive",
    };
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } })}>
        <MemoryRouter initialEntries={["/threats"]}>
          <AuthProvider>
            <LiveSession>
              <Routes>
                <Route path="/threats" element={<Threats />} />
                <Route path="/remediation" element={<Remediation />} />
              </Routes>
            </LiveSession>
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await screen.findByTestId(`row-${threat!.id}`);
    fireEvent.click(screen.getByTestId(`row-${threat!.id}`));
    await waitFor(() => expect(screen.getByText("Change status")).toBeInTheDocument(), { timeout: 15_000 });
    const renderedStatuses = new Set(
      screen.getAllByRole("button")
        .map(button => button.textContent?.trim() ?? "")
        .filter(label => Object.values(statusLabels).includes(label)),
    );
    const picker = screen.queryByRole("combobox", { name: "Move to status" }) as HTMLSelectElement | null;
    Array.from(picker?.options ?? []).forEach(option => {
      if (option.value) renderedStatuses.add(option.textContent ?? "");
    });
    expect([...renderedStatuses].sort()).toEqual(detail.allowedTransitions.map(status => statusLabels[status]).sort());

    fireEvent.click(screen.getByRole("button", { name: "Raise remediation" }));
    expect(await screen.findByRole("button", { name: "Raise finding" })).toBeInTheDocument();
    expect(screen.getByDisplayValue(`Contain: ${threat!.title}`)).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Owner" })).toBeInTheDocument();
    expect(screen.getByLabelText("Due")).toHaveAttribute("type", "date");
    expect(await screen.findByRole("option", { name: "admin@wayam.ai" })).toBeInTheDocument();
  }, 30_000);
});

describe("live backend: governance exports", () => {
  live("F8 · Policy, audit integrity, CSV and risk report endpoints are reachable", async () => {
    const settings = await api.get<{ policyLibraryUrl: string | null }>("/api/organization/settings");
    expect("policyLibraryUrl" in settings).toBe(true);

    const policies = await api.list<{ id: number; documentUrl: string | null }>("/api/policies");
    expect(policies.items.length).toBeGreaterThan(0);
    expect(policies.items[0]).toHaveProperty("documentUrl");

    const integrity = await api.get<{ intact: boolean; checked: number; firstBrokenId: number | null }>("/api/audit/verify");
    expect(typeof integrity.intact).toBe("boolean");
    console.info(`[live] Audit chain integrity: ${integrity.intact ? "intact" : "failed"} (${integrity.checked} checked)`);

    const [auditCsv, riskPdf, riskCsv] = await Promise.all([
      api.download("/api/audit?format=csv"),
      api.download("/api/reports/risk-assessment.pdf"),
      api.download("/api/reports/risk-assessment.csv"),
    ]);
    expect(auditCsv.filename).toBe("audit-log.csv");
    expect(riskPdf.filename).toBe("risk-assessment.pdf");
    expect(riskCsv.filename).toBe("risk-assessment.csv");
    expect(auditCsv.blob.size).toBeGreaterThan(0);
    expect(riskPdf.blob.size).toBeGreaterThan(0);
    expect(riskCsv.blob.size).toBeGreaterThan(0);
  }, 30_000);
});
