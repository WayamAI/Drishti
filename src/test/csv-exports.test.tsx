import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DataTable, type Column } from "@/components/DataTable";
import { setAuthTokenGetter } from "@/lib/apiClient";

type Row = { id: number; name: string };
const columns: Column<Row>[] = [{
  id: "name", header: "Name", cell: row => row.name, searchValue: row => row.name,
}];

let requests: Array<{ url: string; authorization: string | null }> = [];
let originalCreate: PropertyDescriptor | undefined;
let originalRevoke: PropertyDescriptor | undefined;

beforeEach(() => {
  requests = [];
  vi.stubEnv("VITE_API_BASE_URL", "http://api.test");
  setAuthTokenGetter(() => "test-token");
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({ url: String(input), authorization: new Headers(init?.headers).get("authorization") });
    return new Response("name\r\nBilling Engine DB\r\n", {
      status: 200,
      headers: { "content-type": "text/csv", "content-disposition": "attachment; filename=\"assets.csv\"" },
    });
  }));
  originalCreate = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
  originalRevoke = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:test") });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  setAuthTokenGetter(null);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  if (originalCreate) Object.defineProperty(URL, "createObjectURL", originalCreate);
  else Reflect.deleteProperty(URL, "createObjectURL");
  if (originalRevoke) Object.defineProperty(URL, "revokeObjectURL", originalRevoke);
  else Reflect.deleteProperty(URL, "revokeObjectURL");
});

describe("DataTable CSV export", () => {
  it("sends current filters/search with Bearer auth and excludes pagination", async () => {
    render(
      <DataTable
        label="Assets"
        rows={[{ id: 1, name: "Billing Engine DB" }]}
        columns={columns}
        getRowId={row => row.id}
        csvExport={{ path: "/api/assets", params: { page: 4, pageSize: 25, band: "HIGH", search: "billing" } }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    await waitFor(() => expect(requests).toHaveLength(1));
    const request = new URL(requests[0].url);
    expect(request.pathname).toBe("/api/assets");
    expect(request.searchParams.get("format")).toBe("csv");
    expect(request.searchParams.get("band")).toBe("HIGH");
    expect(request.searchParams.get("search")).toBe("billing");
    expect(request.searchParams.has("page")).toBe(false);
    expect(request.searchParams.has("pageSize")).toBe(false);
    expect(requests[0].authorization).toBe("Bearer test-token");
  });

  it("passes local filtered rows to the local CSV exporter", async () => {
    let exported: Row[] = [];
    render(
      <DataTable
        label="PHI inventory"
        rows={[{ id: 1, name: "Clinical" }, { id: 2, name: "Financial" }]}
        columns={columns}
        getRowId={row => row.id}
        searchPlaceholder="Search PHI categories"
        csvExport={{ exportRows: async rows => { exported = rows; } }}
      />,
    );

    fireEvent.change(screen.getByLabelText("Search PHI categories"), { target: { value: "Clinical" } });
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    await waitFor(() => expect(exported.map(row => row.name)).toEqual(["Clinical"]));
    expect(requests).toHaveLength(0);
  });
});