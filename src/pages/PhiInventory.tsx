import { useMemo, useState } from "react";
import { Card, Badge, Btn, Input, Select, Modal } from "@/components/ui-bits";
import { AppIcon } from "@/components/AppIcon";
import { DomainIcon } from "@/components/DomainIcon";
import { DataTable, type Column } from "@/components/DataTable";
import { PageHeader, MetricCard, FieldGroup, Field } from "@/components/ui-patterns";
import { usePhiInventory, useCreatePhiType } from "@/hooks/usePhiInventory";
import { useCanWrite } from "@/hooks/use-auth";
import { describeApiError, toApiError } from "@/lib/apiErrors";
import { notify } from "@/lib/notify";
import { withRows } from "@/lib/listQuery";
import { SENSITIVITY_TONE } from "@/lib/risk";
import type { ApiPhiCategory, Sensitivity } from "@/lib/apiTypes";
import { LOCALE } from "@/lib/format";
import { csvBlob } from "@/lib/csv";
import { downloadBlob } from "@/lib/download";

/**
 * PHI inventory — one row per category of protected health information:
 * how sensitive it is, which systems hold it, how much is held, and how much
 * of it moves unencrypted. Aggregated from /api/phi-inventory, which reports
 * categories and volumes only — never a single patient's record.
 */

const SENSITIVITIES: Sensitivity[] = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];

export default function PhiInventory() {
  const canWrite = useCanWrite();
  const inventory = usePhiInventory();
  const rows = useMemo(() => inventory.data ?? [], [inventory.data]);
  const [createOpen, setCreateOpen] = useState(false);

  const totals = useMemo(() => ({
    categories: rows.length,
    recordsHeld: rows.reduce((s, r) => s + r.recordsHeld, 0),
    unencryptedFlows: rows.reduce((s, r) => s + r.unencryptedFlows, 0),
    systems: new Set(rows.flatMap(r => r.systems.map(s => s.assetId))).size,
  }), [rows]);

  const columns: Column<ApiPhiCategory>[] = [
    {
      id: "name",
      header: "Category",
      sortValue: r => r.name,
      searchValue: r => r.name,
      cell: r => (
        <div className="flex items-center gap-2.5">
          <DomainIcon name="phi" size={18} className="text-icon-tertiary" />
          <span className="truncate text-body-md text-primary">{r.name}</span>
        </div>
      ),
    },
    {
      id: "sensitivity",
      header: "Sensitivity",
      sortValue: r => SENSITIVITIES.indexOf(r.sensitivity),
      cell: r => <Badge tone={SENSITIVITY_TONE[r.sensitivity]}>{r.sensitivity}</Badge>,
    },
    {
      id: "systems",
      header: "Systems",
      hideBelow: "md",
      searchValue: r => r.systems.map(s => s.assetName).join(" "),
      cell: r => (
        <span className="truncate text-body-sm text-secondary" title={r.systems.map(s => s.assetName).join(", ")}>
          {r.systems.length === 0 ? "—" : `${r.systems.length} system${r.systems.length === 1 ? "" : "s"}`}
        </span>
      ),
    },
    {
      id: "recordsHeld",
      header: "Records held",
      align: "right",
      sortValue: r => r.recordsHeld,
      cell: r => <span className="tabular text-primary">{r.recordsHeld.toLocaleString(LOCALE)}</span>,
    },
    {
      id: "recordsPerDayInTransit",
      header: "Records/day in transit",
      align: "right",
      hideBelow: "lg",
      sortValue: r => r.recordsPerDayInTransit,
      cell: r => <span className="tabular text-secondary">{r.recordsPerDayInTransit.toLocaleString(LOCALE)}</span>,
    },
    {
      id: "unencryptedFlows",
      header: "Unencrypted flows",
      align: "right",
      sortValue: r => r.unencryptedFlows,
      cell: r => (
        <span className={`tabular ${r.unencryptedFlows > 0 ? "font-medium text-feedback-error" : "text-tertiary"}`}>
          {r.unencryptedFlows}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        icon="phi"
        title="PHI Inventory"
        description="Every category of protected health information Drishti tracks, where it's held, and how it moves."
        actions={
          canWrite ? (
            <Btn variant="primary" onClick={() => setCreateOpen(true)}>
              <AppIcon name="add" size="sm" />
              New category
            </Btn>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="PHI categories" art="phi" value={inventory.data ? totals.categories : undefined} icon="record" domainIcon="phi" />
        <MetricCard label="Systems holding PHI" art="database" value={inventory.data ? totals.systems : undefined} icon="database" domainIcon="asset" />
        <MetricCard
          label="Records held"
          art="chart"
          value={inventory.data ? totals.recordsHeld.toLocaleString(LOCALE) : undefined}
          icon="chart" domainIcon="phi"
        />
        <MetricCard
          label="Unencrypted flows"
          art="kpiUnencrypted"
          value={inventory.data ? totals.unencryptedFlows : undefined}
          icon="unlocked" domainIcon="dataFlow"
          tone="danger"
          emphasis={Boolean(totals.unencryptedFlows)}
        />
      </div>

      <Card className="p-4">
        <DataTable
          label="PHI inventory"
          csvExport={{
            exportRows: async currentRows => {
              const rows = [
                ["Category", "Sensitivity", "Systems", "Records held", "Flow count", "Records/day in transit", "Unencrypted flows"],
                ...currentRows.map(row => [
                  row.name,
                  row.sensitivity,
                  row.systems.map(system => system.assetName).join("; "),
                  row.recordsHeld,
                  row.flowCount,
                  row.recordsPerDayInTransit,
                  row.unencryptedFlows,
                ]),
              ];
              downloadBlob(csvBlob(rows), `drishti-phi-inventory-${new Date().toISOString().slice(0, 10)}.csv`);
            },
          }}
          query={withRows(inventory, rows)}
          columns={columns}
          getRowId={r => r.id}
          initialSort={{ columnId: "recordsHeld", direction: "desc" }}
          searchPlaceholder="Search by category or system…"
          emptyArt="emptyRisks"
          emptyTitle="No PHI categories recorded"
          emptyMessage="No categories were returned by the API."
        />
      </Card>

      {createOpen && <CreatePhiTypeModal onClose={() => setCreateOpen(false)} />}
    </div>
  );
}

function CreatePhiTypeModal({ onClose }: { onClose: () => void }) {
  const create = useCreatePhiType();
  const [name, setName] = useState("");
  const [sensitivity, setSensitivity] = useState<Sensitivity>("MEDIUM");
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (!name.trim()) { setError("Name is required."); return; }
    try {
      await create.mutateAsync({ name: name.trim(), sensitivity });
      notify.success(`PHI category “${name.trim()}” created`);
      onClose();
    } catch (err) {
      setError(describeApiError(toApiError(err)).message);
    }
  };

  return (
    <Modal open onClose={onClose} title="New PHI category" size="sm">
      <div className="space-y-3">
        <label className="block">
          <span className="mb-1 block text-body-sm text-secondary">Name</span>
          <Input
            className="w-full"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="Behavioral Health"
            disabled={create.isPending}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-body-sm text-secondary">Sensitivity</span>
          <Select
            className="w-full"
            value={sensitivity}
            onChange={e => setSensitivity(e.target.value as Sensitivity)}
            disabled={create.isPending}
          >
            {SENSITIVITIES.map(v => <option key={v} value={v}>{v}</option>)}
          </Select>
        </label>
        <FieldGroup title="After creating">
          <Field label="Next step" value="Link this category to assets from the asset's PHI tab." />
        </FieldGroup>
      </div>

      {error && (
        <div role="alert" className="mt-3 rounded-lg border border-feedback-error-stroke bg-feedback-error-background px-3 py-2 text-body-sm text-feedback-error">
          {error}
        </div>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <Btn variant="outline" onClick={onClose} disabled={create.isPending}>Cancel</Btn>
        <Btn variant="primary" onClick={() => void submit()} disabled={create.isPending}>
          {create.isPending ? "Creating…" : "Create category"}
        </Btn>
      </div>
    </Modal>
  );
}
