import { useState } from "react";
import { Card, Badge, Btn, Input, SlideOver } from "@/components/ui-bits";
import { AppIcon } from "@/components/AppIcon";
import { DataTable, type Column } from "@/components/DataTable";
import { listAsQuery } from "@/lib/listQuery";
import { PageHeader, Field, FieldGroup, EntityAvatar } from "@/components/ui-patterns";
import { useAudit, useAuditIntegrity, type AuditListParams } from "@/hooks/useGovernance";
import { useListControls } from "@/hooks/useListControls";
import type { ApiAuditEntry } from "@/lib/apiTypes";
import { LOCALE, DATETIME_OPTIONS } from "@/lib/format";
import { api, toQuery } from "@/lib/apiClient";
import { notifyApiError } from "@/lib/apiErrors";
import { notify } from "@/lib/notify";
import { downloadBlob } from "@/lib/download";
import {
  auditIconFor as iconFor, auditResultTone as resultTone,
  humaniseAction as humanise, describeAuditSubject,
} from "@/lib/audit";

/**
 * Audit trail — who did what, to what, when, and with what result.
 *
 * Replaces a page that rendered twenty fabricated log rows from a fixture.
 * This one is the real thing: GET /api/audit, ADMIN-only, newest first, and
 * strictly read-only. There is no write path in the API and there is none
 * here — a trail you can add entries to is not a trail.
 *
 * Every mutation elsewhere in the app invalidates this query, so an action
 * taken in another tab shows up here without a manual refresh.
 */

const fmtWhen = (iso: string) => new Date(iso).toLocaleString(LOCALE, DATETIME_OPTIONS);

export default function AuditPage() {
  const controls = useListControls<Pick<AuditListParams, "action" | "entityType" | "entityId" | "actorUserId" | "from" | "to">>({
    action: undefined,
    entityType: undefined,
    entityId: undefined,
    actorUserId: undefined,
    from: undefined,
    to: undefined,
  });
  const entries = useAudit(controls.params);
  const integrity = useAuditIntegrity();
  const [selected, setSelected] = useState<ApiAuditEntry | null>(null);
  const [exporting, setExporting] = useState(false);

  const exportCsv = async () => {
    setExporting(true);
    try {
      const query: Record<string, unknown> = { ...controls.filters, format: "csv" };
      const { blob, filename } = await api.download(`/api/audit${toQuery(query)}`);
      downloadBlob(blob, filename ?? `drishti-audit-${new Date().toISOString().slice(0, 10)}.csv`);
      notify.success("Audit CSV downloaded");
    } catch (error) {
      notifyApiError(error);
    } finally {
      setExporting(false);
    }
  };

  const clearFilters = () => {
    controls.setFilter("action", undefined);
    controls.setFilter("entityType", undefined);
    controls.setFilter("entityId", undefined);
    controls.setFilter("actorUserId", undefined);
    controls.setFilter("from", undefined);
    controls.setFilter("to", undefined);
  };

  const columns: Column<ApiAuditEntry>[] = [
    {
      id: "when",
      header: "When",
      width: "w-44",
      sortValue: e => -new Date(e.createdAt).getTime(),
      cell: e => <span className="tabular text-tertiary">{fmtWhen(e.createdAt)}</span>,
    },
    {
      id: "actor",
      header: "Actor",
      hideBelow: "sm",
      sortValue: e => e.actor?.email ?? null,
      cell: e => e.actor
        ? <span className="truncate text-body-sm text-primary">{e.actor.email}</span>
        : <span className="text-tertiary">System</span>,
    },
    {
      id: "action",
      header: "Action",
      sortValue: e => e.action,
      cell: e => (
        <div className="flex items-center gap-2.5">
          <EntityAvatar icon={iconFor(e.action)} tone="muted" size="sm" />
          <span className="truncate text-body-md text-primary">{humanise(e.action)}</span>
        </div>
      ),
    },
    {
      id: "entity",
      header: "Subject",
      hideBelow: "md",
      sortValue: e => describeAuditSubject(e),
      cell: e => {
        const subject = describeAuditSubject(e);
        return subject
          ? <span className="truncate text-body-sm text-secondary" title={e.entityType ? `${e.entityType} #${e.entityId}` : undefined}>{subject}</span>
          : <span className="text-tertiary">—</span>;
      },
    },
    {
      id: "result",
      header: "Result",
      sortValue: e => e.result,
      cell: e => <Badge tone={resultTone(e.result)}>{e.result}</Badge>,
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        icon="audit"
        title="Audit Trail"
        description="Every recorded action across the organisation, newest first. Read-only by design."
        actions={
          <>
            <Btn variant="outline" onClick={() => void entries.refresh()} disabled={entries.isFetching}>
              <AppIcon name="refresh" size="sm" spin={entries.isFetching} />
              Refresh
            </Btn>
            <Btn variant="outline" onClick={() => void exportCsv()} disabled={exporting}>
              <AppIcon name="download" size="sm" />
              {exporting ? "Exporting…" : "Export CSV"}
            </Btn>
          </>
        }
        meta={
          <div className="flex flex-wrap items-center gap-2">
            {entries.meta && (
              <span className="text-caption text-tertiary">
                {entries.meta.total.toLocaleString(LOCALE)} recorded events
              </span>
            )}
            {integrity.isLoading && <Badge tone="muted">Checking integrity…</Badge>}
            {integrity.data?.intact && (
              <Badge tone="success">Integrity intact · {integrity.data.checked} checked</Badge>
            )}
            {integrity.data && !integrity.data.intact && (
              <Badge tone="danger">
                Integrity failure{integrity.data.firstBrokenId ? ` at event ${integrity.data.firstBrokenId}` : ""}
              </Badge>
            )}
            {integrity.isError && (
              <Btn variant="outline" onClick={() => void integrity.refresh()} disabled={integrity.isFetching}>
                Integrity unavailable · Retry
              </Btn>
            )}
          </div>
        }
      />

      <Card className="p-4">
        <DataTable
          label="Audit trail"
          query={listAsQuery(entries)}
          server={{
            meta: entries.meta,
            page: controls.page,
            onPageChange: controls.setPage,
            pageSize: controls.pageSize,
            onPageSizeChange: controls.setPageSize,
            isPaging: entries.isPaging,
          }}
          columns={columns}
          getRowId={e => e.id}
          onRowClick={e => setSelected(e)}
          isRowActive={e => e.id === selected?.id}
          emptyIcon="audit"
          emptyArt="emptyAudit"
          emptyTitle="No recorded activity"
          emptyMessage="Nothing has been recorded against this organisation yet."
          noMatchTitle="Nothing on this page"
          toolbar={
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
              <label className="block">
                <span className="mb-1 block text-caption text-tertiary">Action</span>
                <Input aria-label="Filter by action" value={controls.filters.action ?? ""} onChange={e => controls.setFilter("action", e.target.value || undefined)} placeholder="POLICY_UPDATED" className="w-full" />
              </label>
              <label className="block">
                <span className="mb-1 block text-caption text-tertiary">Entity type</span>
                <Input aria-label="Filter by entity type" value={controls.filters.entityType ?? ""} onChange={e => controls.setFilter("entityType", e.target.value || undefined)} placeholder="POLICY" className="w-full" />
              </label>
              <label className="block">
                <span className="mb-1 block text-caption text-tertiary">Entity ID</span>
                <Input aria-label="Filter by entity ID" type="number" min="1" value={controls.filters.entityId ?? ""} onChange={e => controls.setFilter("entityId", e.target.value ? Number(e.target.value) : undefined)} className="w-full" />
              </label>
              <label className="block">
                <span className="mb-1 block text-caption text-tertiary">Actor user ID</span>
                <Input aria-label="Filter by actor user ID" type="number" min="1" value={controls.filters.actorUserId ?? ""} onChange={e => controls.setFilter("actorUserId", e.target.value ? Number(e.target.value) : undefined)} className="w-full" />
              </label>
              <label className="block">
                <span className="mb-1 block text-caption text-tertiary">From</span>
                <Input aria-label="Filter from date" type="date" value={controls.filters.from ?? ""} onChange={e => controls.setFilter("from", e.target.value || undefined)} className="w-full" />
              </label>
              <div className="flex items-end gap-2">
                <label className="block min-w-0 flex-1">
                  <span className="mb-1 block text-caption text-tertiary">To</span>
                  <Input aria-label="Filter to date" type="date" value={controls.filters.to ?? ""} onChange={e => controls.setFilter("to", e.target.value || undefined)} className="w-full" />
                </label>
                <Btn variant="outline" onClick={clearFilters}>Clear</Btn>
              </div>
            </div>
          }
        />
      </Card>

      <SlideOver
        open={selected !== null}
        onClose={() => setSelected(null)}
        width={460}
        title={selected ? humanise(selected.action) : "Event"}
      >
        {selected && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <EntityAvatar icon={iconFor(selected.action)} tone={resultTone(selected.result)} size="lg" />
              <div>
                <Badge tone={resultTone(selected.result)}>{selected.result}</Badge>
                <p className="mt-1.5 text-body-sm text-tertiary">{fmtWhen(selected.createdAt)}</p>
              </div>
            </div>

            <FieldGroup title="Event">
              <Field label="Action" value={<span className="font-mono text-body-sm">{selected.action}</span>} />
              <Field label="Actor" value={selected.actor?.email ?? "System"} />
              <Field
                label="Subject"
                value={selected.entityType ? `${selected.entityType} #${selected.entityId}` : "—"}
              />
              <Field label="Result" value={selected.result} />
              <Field label="Source IP" value={selected.ip ?? "—"} />
              <Field label="Recorded" value={fmtWhen(selected.createdAt)} />
            </FieldGroup>

            {selected.metadata && Object.keys(selected.metadata).length > 0 && (
              <FieldGroup title="Details">
                {/*
                  Rendered as JSON rather than parsed into prose: the shape
                  varies by action, and inventing a sentence per action is how
                  a log starts saying things the record does not.
                  Credentials and patient identifiers are stripped server-side
                  before storage.
                */}
                <pre className="overflow-x-auto rounded-lg border border-muted bg-raised p-2.5 text-caption text-secondary">
                  {JSON.stringify(selected.metadata, null, 2)}
                </pre>
              </FieldGroup>
            )}
          </div>
        )}
      </SlideOver>
    </div>
  );
}
