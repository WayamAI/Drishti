import { useState } from "react";
import { Card, Badge, Btn, Input, Select, Modal } from "@/components/ui-bits";
import { AppIcon } from "@/components/AppIcon";
import { DataTable, type Column } from "@/components/DataTable";
import { listAsQuery } from "@/lib/listQuery";
import { PageHeader, MetricCard, FilterBar, EntityAvatar } from "@/components/ui-patterns";
import {
  useIdentities, useOrgMembers, useOrganization, useAdminMembers,
  useInviteMember, useChangeMemberRole, useDeactivateMember, useReactivateMember,
  useApiKeys, useCreateApiKey, useRevokeApiKey,
} from "@/hooks/useGovernance";
import { useListControls } from "@/hooks/useListControls";
import { useIsAdmin } from "@/hooks/use-auth";
import type { ApiAdminMember, ApiIdentity } from "@/lib/apiTypes";
import { LOCALE, DATE_OPTIONS } from "@/lib/format";
import { notifyApiError } from "@/lib/apiErrors";
import { notify } from "@/lib/notify";

/**
 * People and service accounts known to the organisation.
 *
 * Two populations, deliberately shown together but labelled apart:
 *
 *   Identities — everyone who can reach a PHI system. Mostly not Drishti
 *                users at all: clinicians, contractors, ETL service accounts.
 *   Members    — the accounts that can sign in to Drishti itself.
 *
 * Conflating them would be a security reporting error, not a layout one: an
 * "inactive" clinician still holding ADMIN on an imaging archive is a finding,
 * and it has nothing to do with whether they can log into this product.
 *
 * Role changes are not offered. The API has no endpoint for them, and a
 * control that silently did nothing would be worse than its absence.
 */
export default function Users() {
  const isAdmin = useIsAdmin();
  const controls = useListControls<{ kind?: string }>({ kind: undefined });
  const identities = useIdentities(controls.params);
  const members = useOrgMembers();
  const adminMembers = useAdminMembers({ enabled: isAdmin });
  const org = useOrganization();
  const [inviteOpen, setInviteOpen] = useState(false);
  const activeAdminCount = (adminMembers.data ?? []).filter(member => member.active && member.role === "ADMIN").length;
  const [deactivateTarget, setDeactivateTarget] = useState<ApiAdminMember | null>(null);
  const changeMemberRole = useChangeMemberRole();
  const deactivateMember = useDeactivateMember();
  const reactivateMember = useReactivateMember();

  const runMemberMutation = async (request: Promise<unknown>, successMessage: string) => {
    try {
      await request;
      notify.success(successMessage);
    } catch (error) {
      notifyApiError(error);
    }
  };

  const changeRole = (userId: number, role: "ADMIN" | "ANALYST" | "VIEWER") =>
    runMemberMutation(changeMemberRole.mutateAsync({ userId, role }), "Member role updated");

  const columns: Column<ApiIdentity>[] = [
    {
      id: "name",
      header: "Identity",
      sortValue: i => i.displayName,
      cell: i => (
        <div className="flex items-center gap-2.5">
          <EntityAvatar icon="identity" tone="muted" size="sm" />
          <div className="min-w-0">
            <div className={`truncate text-body-md text-primary ${!i.active ? "line-through opacity-70" : ""}`}>
              {i.displayName}
            </div>
            <div className="truncate text-caption text-tertiary">
              {i.email ?? "No email · service account"}
            </div>
          </div>
        </div>
      ),
    },
    {
      id: "kind",
      header: "Kind",
      hideBelow: "sm",
      sortValue: i => i.kind,
      cell: i => (
        <Badge variant="soft" tone={i.kind === "SERVICE_ACCOUNT" ? "info" : "muted"}>
          {i.kind === "SERVICE_ACCOUNT" ? "Service" : "User"}
        </Badge>
      ),
    },
    {
      id: "department",
      header: "Department",
      hideBelow: "md",
      sortValue: i => i.department ?? null,
      cell: i => i.department ?? <span className="text-tertiary">—</span>,
    },
    {
      id: "grants",
      header: "Active grants",
      align: "right",
      sortValue: i => i.activeGrants,
      cell: i => i.activeGrants,
    },
    {
      id: "mfa",
      header: "MFA",
      hideBelow: "lg",
      sortValue: i => Number(i.mfaEnabled),
      cell: i => i.mfaEnabled
        ? <Badge variant="soft" tone="success">Enabled</Badge>
        : <Badge variant="soft" tone="warning">Not enabled</Badge>,
    },
    {
      id: "status",
      header: "Status",
      sortValue: i => Number(i.active),
      cell: i => i.active
        ? <Badge tone="success">Active</Badge>
        : <Badge tone="danger">Deactivated</Badge>,
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        icon="identity"
        title="Identities & Members"
        description="Everyone who can reach a PHI system, and separately the accounts that can sign in to Drishti."
        actions={
          <>
            <Btn variant="outline" onClick={() => void identities.refresh()} disabled={identities.isFetching}>
              <AppIcon name="refresh" size="sm" spin={identities.isFetching} />
              Refresh
            </Btn>
            {isAdmin && (
              <Btn variant="primary" onClick={() => setInviteOpen(true)}>
                <AppIcon name="add" size="sm" />
                Invite member
              </Btn>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Identities" art="identity" value={identities.meta?.total} icon="identity" domainIcon="identity" />
        <MetricCard label="Drishti members" art="members" value={members.data?.length} icon="access" domainIcon="identity" />
        <MetricCard label="Assets" art="kpiAssets" value={org.data?.counts.assets} icon="database" domainIcon="asset" />
        <MetricCard label="Organisation" art="organisation" value={org.data?.name} icon="facility" domainIcon="dashboard" />
      </div>

      <Card className="p-4">
        <DataTable
          label="Identities"
          csvExport={{ path: "/api/identities", params: controls.params }}
          query={listAsQuery(identities)}
          server={{
            meta: identities.meta,
            page: controls.page,
            onPageChange: controls.setPage,
            pageSize: controls.pageSize,
            onPageSizeChange: controls.setPageSize,
            onSearch: controls.setSearch,
            searchValue: controls.search,
            isPaging: identities.isPaging,
          }}
          columns={columns}
          getRowId={i => i.id}
          searchPlaceholder="Search identities…"
          emptyTitle="No identities recorded"
          emptyMessage="No people or service accounts have been recorded yet."
          toolbar={
            <FilterBar
              label="Filter by kind"
              value={controls.filters.kind ?? "all"}
              onChange={v => controls.setFilter("kind", v === "all" ? undefined : v)}
              options={[
                { value: "all", label: "All" },
                { value: "USER", label: "People" },
                { value: "SERVICE_ACCOUNT", label: "Service accounts" },
              ]}
            />
          }
        />
      </Card>

      <Card className="p-4">
        <div className="mb-3">
          <h3 className="font-display text-heading-md text-primary">Drishti members</h3>
          <p className="mt-0.5 text-body-sm text-tertiary">
            Accounts that can sign in to this product. Distinct from the
            identities above, which are the people and services that reach PHI.
          </p>
        </div>
        {isAdmin && adminMembers.isLoading ? (
          <div role="status" className="h-20 animate-pulse rounded bg-raised-2" />
        ) : isAdmin && adminMembers.isError ? (
          <div role="alert" className="py-4 text-body-sm text-feedback-error">
            Unable to load members: {adminMembers.error?.message ?? "The request failed."}
          </div>
        ) : !isAdmin && members.isLoading ? (
          <div role="status" className="h-20 animate-pulse rounded bg-raised-2" />
        ) : !isAdmin && members.isError ? (
          <div role="alert" className="py-4 text-body-sm text-feedback-error">
            Unable to load members: {members.error?.message ?? "The request failed."}
          </div>
        ) : isAdmin ? (
          (adminMembers.data ?? []).length === 0 ? (
            <p className="py-4 text-center text-body-sm text-tertiary">No members returned.</p>
          ) : (
            <ul className="divide-y divide-muted">
              {(adminMembers.data ?? []).map(member => {
                const isLastAdmin = member.active && member.role === "ADMIN" && activeAdminCount <= 1;
                return (
                  <AdminMemberRow
                    key={member.userId}
                    member={member}
                    lastAdmin={isLastAdmin}
                    onRoleChange={role => void changeRole(member.userId, role)}
                    onDeactivate={() => setDeactivateTarget(member)}
                    onReactivate={() => void runMemberMutation(reactivateMember.mutateAsync(member.userId), "Member reactivated")}
                    busy={changeMemberRole.isPending || deactivateMember.isPending || reactivateMember.isPending}
                  />
                );
              })}
            </ul>
          )
        ) : (members.data ?? []).length === 0 ? (
          <p className="py-4 text-center text-body-sm text-tertiary">No members returned.</p>
        ) : (
          <ul className="divide-y divide-muted">
            {(members.data ?? []).map(m => (
              <li key={m.userId} className="flex items-center justify-between gap-3 py-2.5">
                <span className="flex min-w-0 items-center gap-2.5">
                  <EntityAvatar icon="identity" tone="muted" size="sm" />
                  <span className="truncate text-body-md text-primary">{m.email}</span>
                </span>
                <span className="flex flex-shrink-0 items-center gap-3">
                  <span className="text-caption text-tertiary">
                    since {new Date(m.memberSince).toLocaleDateString(LOCALE, DATE_OPTIONS)}
                  </span>
                  <Badge variant="soft" tone={m.role === "ADMIN" ? "danger" : m.role === "ANALYST" ? "warning" : "muted"}>
                    {m.role}
                  </Badge>
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-caption text-tertiary">
          {isAdmin
            ? "A role change affects this organization only. The API protects the last active administrator."
            : "Roles are managed by an administrator."}
        </p>
      </Card>

      {isAdmin && <ApiKeyManager />}
      {isAdmin && inviteOpen && <InviteMemberModal onClose={() => setInviteOpen(false)} />}
      {isAdmin && deactivateTarget && (
        <Modal open onClose={() => setDeactivateTarget(null)} title="Deactivate member" size="sm">
          <p className="text-body-sm text-secondary">
            Deactivate {deactivateTarget.email}? They will no longer be able to access this organization.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <Btn variant="outline" onClick={() => setDeactivateTarget(null)}>Cancel</Btn>
            <Btn
              variant="danger"
              disabled={deactivateMember.isPending}
              onClick={() => void runMemberMutation(deactivateMember.mutateAsync(deactivateTarget.userId), "Member deactivated")
                .then(() => setDeactivateTarget(null))}
            >
              {deactivateMember.isPending ? "Deactivating…" : "Deactivate"}
            </Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}

function AdminMemberRow({
  member, lastAdmin, busy, onRoleChange, onDeactivate, onReactivate,
}: {
  member: ApiAdminMember;
  lastAdmin: boolean;
  busy: boolean;
  onRoleChange: (role: "ADMIN" | "ANALYST" | "VIEWER") => void;
  onDeactivate: () => void;
  onReactivate: () => void;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-2.5">
      <span className="flex min-w-0 items-center gap-2.5">
        <EntityAvatar icon="identity" tone={member.active ? "muted" : "danger"} size="sm" />
        <span className="min-w-0">
          <span className="block truncate text-body-sm text-primary">{member.email}</span>
          <span className="block text-caption text-tertiary">
            since {new Date(member.memberSince).toLocaleDateString(LOCALE, DATE_OPTIONS)} · {member.mfaEnabled ? "MFA enabled" : "No MFA"}
          </span>
        </span>
      </span>
      <span className="flex flex-wrap items-center gap-2">
        {lastAdmin && <Badge tone="warning">Last active admin</Badge>}
        <Select
          aria-label={`Role for ${member.email}`}
          value={member.role}
          disabled={busy || lastAdmin}
          onChange={event => onRoleChange(event.target.value as "ADMIN" | "ANALYST" | "VIEWER")}
        >
          <option value="ADMIN">Admin</option>
          <option value="ANALYST">Analyst</option>
          <option value="VIEWER">Viewer</option>
        </Select>
        {member.active ? (
          <Btn variant="danger" disabled={busy || lastAdmin} onClick={onDeactivate}>Deactivate</Btn>
        ) : (
          <Btn variant="outline" disabled={busy} onClick={onReactivate}>Reactivate</Btn>
        )}
      </span>
    </li>
  );
}

function InviteMemberModal({ onClose }: { onClose: () => void }) {
  const invite = useInviteMember();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"ADMIN" | "ANALYST" | "VIEWER">("VIEWER");
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    try {
      await invite.mutateAsync({ email: email.trim(), role });
      notify.success("Invitation sent");
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to send the invitation.");
    }
  };

  return (
    <Modal open onClose={onClose} title="Invite member" size="sm">
      <div className="space-y-3">
        <label className="block">
          <span className="mb-1 block text-body-sm text-secondary">Email</span>
          <Input type="email" className="w-full" value={email} onChange={event => setEmail(event.target.value)} disabled={invite.isPending} />
        </label>
        <label className="block">
          <span className="mb-1 block text-body-sm text-secondary">Role</span>
          <Select className="w-full" value={role} onChange={event => setRole(event.target.value as typeof role)} disabled={invite.isPending}>
            <option value="VIEWER">Viewer</option>
            <option value="ANALYST">Analyst</option>
            <option value="ADMIN">Admin</option>
          </Select>
        </label>
        {error && <p role="alert" className="text-body-sm text-feedback-error">{error}</p>}
        <div className="flex justify-end gap-2">
          <Btn variant="outline" onClick={onClose} disabled={invite.isPending}>Cancel</Btn>
          <Btn variant="primary" onClick={() => void submit()} disabled={invite.isPending}>
            {invite.isPending ? "Sending…" : "Send invite"}
          </Btn>
        </div>
      </div>
    </Modal>
  );
}

function ApiKeyManager() {
  const keys = useApiKeys();
  const create = useCreateApiKey();
  const revoke = useRevokeApiKey();
  const [name, setName] = useState("");
  const [createdKey, setCreatedKey] = useState<{ name: string; secret: string } | null>(null);
  const [revokeId, setRevokeId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const createKey = async () => {
    setError(null);
    if (!name.trim()) { setError("Enter a name for this API key."); return; }
    try {
      const result = await create.mutateAsync({ name: name.trim() });
      setCreatedKey({ name: result.name, secret: result.secret });
      create.reset();
      setName("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to create the API key.");
    }
  };

  const copySecret = async () => {
    try {
      if (!navigator.clipboard) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(createdKey?.secret ?? "");
      notify.success("API key copied");
    } catch {
      notify.error("Clipboard unavailable. Select and copy the key before closing this dialog.");
    }
  };

  return (
    <Card className="p-4">
      <div className="mb-3">
        <h3 className="font-display text-heading-md text-primary">API keys</h3>
        <p className="mt-0.5 text-body-sm text-tertiary">Keys grant import access to this organization. The secret is shown once at creation.</p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-[220px] flex-1">
          <span className="mb-1 block text-caption text-tertiary">Key name</span>
          <Input className="w-full" value={name} onChange={event => setName(event.target.value)} placeholder="Nightly asset import" disabled={create.isPending} />
        </label>
        <Btn variant="primary" onClick={() => void createKey()} disabled={create.isPending}>
          <AppIcon name="add" size="sm" />
          {create.isPending ? "Creating…" : "Create API key"}
        </Btn>
      </div>
      {error && <p role="alert" className="mt-2 text-body-sm text-feedback-error">{error}</p>}
      {keys.isLoading ? (
        <p role="status" className="mt-4 text-body-sm text-tertiary">Loading API keys…</p>
      ) : keys.isError ? (
        <p role="alert" className="mt-4 text-body-sm text-feedback-error">API keys unavailable: {keys.error?.message}</p>
      ) : (keys.data ?? []).length === 0 ? (
        <p className="mt-4 text-body-sm text-tertiary">No API keys have been created.</p>
      ) : (
        <ul className="mt-4 divide-y divide-muted">
          {(keys.data ?? []).map(key => (
            <li key={key.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <span>
                <span className="block text-body-sm text-primary">{key.name}</span>
                <span className="block text-caption text-tertiary">
                  {key.scope} · created {new Date(key.createdAt).toLocaleDateString(LOCALE, DATE_OPTIONS)}
                  {key.lastUsedAt ? ` · last used ${new Date(key.lastUsedAt).toLocaleDateString(LOCALE, DATE_OPTIONS)}` : " · never used"}
                </span>
              </span>
              {key.revokedAt ? <Badge tone="muted">Revoked</Badge> : (
                revokeId === key.id ? (
                  <span className="flex items-center gap-2">
                    <span className="text-caption text-feedback-error">Revoke this key?</span>
                    <Btn variant="outline" onClick={() => setRevokeId(null)}>Cancel</Btn>
                    <Btn variant="danger" disabled={revoke.isPending} onClick={() => void revoke.mutateAsync(key.id).then(() => { setRevokeId(null); notify.success("API key revoked"); }).catch(notifyApiError)}>Confirm</Btn>
                  </span>
                ) : <Btn variant="outline" onClick={() => setRevokeId(key.id)}>Revoke</Btn>
              )}
            </li>
          ))}
        </ul>
      )}

      {createdKey && (
        <Modal open onClose={() => setCreatedKey(null)} title="Copy your API key" size="md">
          <p className="text-body-sm text-secondary">
            <strong>{createdKey.name}</strong> will not be shown again after this dialog closes.
          </p>
          <code data-testid="created-api-key-secret" className="mt-3 block select-all break-all rounded-lg border border-muted bg-raised p-3 text-body-sm text-primary">
            {createdKey.secret}
          </code>
          <div className="mt-4 flex justify-end gap-2">
            <Btn variant="outline" onClick={() => setCreatedKey(null)}>Close</Btn>
            <Btn variant="primary" onClick={() => void copySecret()}>Copy key</Btn>
          </div>
        </Modal>
      )}
    </Card>
  );
}
