import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card, Badge, Btn, Input, Modal, SectionHeader } from "@/components/ui-bits";
import { AppIcon } from "@/components/AppIcon";
import { PageHeader, Field, FieldGroup } from "@/components/ui-patterns";
import { useAdminMembers, useOrganization } from "@/hooks/useGovernance";
import {
  useAuthSessions, useChangePassword, useConfirmMfaEnrollment, useCurrentAccount,
  useDisableMfa, useRevokeAuthSession, useRevokeOtherSessions, useStartMfaEnrollment,
} from "@/hooks/useAccount";
import { useTheme } from "@/hooks/use-theme";
import { useAuth, useIsAdmin } from "@/hooks/use-auth";
import { notify } from "@/lib/notify";
import { LOCALE, DATE_OPTIONS } from "@/lib/format";
import { cn } from "@/lib/utils";
import { describeApiError, toApiError, notifyApiError } from "@/lib/apiErrors";

const roleLabel = (role?: string | null) =>
  role ? role.charAt(0) + role.slice(1).toLowerCase() : "—";

/**
 * Settings.
 *
 * Deliberately short: the organisation you are in, the account you are
 * signed in with, and the one preference this browser keeps. Everything is
 * either read from the API or a local preference that genuinely persists —
 * no switch here only moves React state and looks like configuration.
 *
 * What left, and why:
 *   - An estate-count KPI row. Assets and vendors are counted on the
 *     dashboard and Identities & Members; on a settings page they were noise.
 *   - The API base URL and a paragraph on token storage. True, but written
 *     for the engineer who built it, not the person who opens this page.
 *   - A theme button labelled with the *current* theme, so "Light" switched
 *     you to dark. A two-option control shows both states and which is on.
 */
export default function Settings() {
  const navigate = useNavigate();
  const org = useOrganization();
  const account = useCurrentAccount();
  const isAdmin = useIsAdmin();
  const adminMembers = useAdminMembers({ enabled: isAdmin });
  const { user, memberships, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const mfaEnabled = account.data?.mfaEnabled
    ?? adminMembers.data?.find(member => member.userId === user?.id)?.mfaEnabled;
  const mfaStatusLoading = account.isLoading || (isAdmin && adminMembers.isLoading);
  const mfaStatusError = account.error?.message ?? (isAdmin ? adminMembers.error?.message : undefined);

  const onSignOut = () => {
    logout();
    notify.success("Signed out");
    navigate("/login", { replace: true });
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Settings"
        description="Your organisation, your account, and how Drishti looks in this browser."
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <SectionHeader title="Organisation" subtitle="The workspace you are signed in to." />
          <FieldGroup>
            <Field label="Name" value={org.data?.name ?? "…"} />
            <Field label="Workspace ID" value={<span className="font-mono text-body-sm">{org.data?.slug ?? "…"}</span>} />
            <Field
              label="Your role here"
              value={org.data ? <Badge variant="soft" tone="info">{roleLabel(org.data.yourRole)}</Badge> : "…"}
            />
            <Field
              label="Created"
              value={org.data ? new Date(org.data.createdAt).toLocaleDateString(LOCALE, DATE_OPTIONS) : "…"}
            />
          </FieldGroup>
          <p className="mt-3 text-caption font-normal text-tertiary">
            Organisation details can't be changed from Drishti.
          </p>
        </Card>

        <Card className="p-4">
          <SectionHeader
            title="Your account"
            subtitle="Who you are signed in as."
            action={
              <Btn variant="outline" onClick={onSignOut}>
                <AppIcon name="logout" size="sm" />
                Sign out
              </Btn>
            }
          />
          <FieldGroup>
            <Field label="Email" value={user?.email ?? "—"} />
            <Field label="Role" value={roleLabel(user?.role)} />
            <Field
              label={memberships.length === 1 ? "Organisation" : "Organisations"}
              value={memberships.length ? memberships.map(m => m.organizationName).join(", ") : "—"}
            />
          </FieldGroup>
        </Card>
      </div>

      <Card className="p-4">
        <SectionHeader title="Appearance" subtitle="Remembered in this browser only." />
        <div role="radiogroup" aria-label="Theme" className="inline-flex rounded-full border border-muted bg-action p-1">
          {(["light", "dark"] as const).map(t => {
            const on = theme === t;
            return (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setTheme(t)}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full px-4 text-label-sm outline-none transition-colors",
                  "focus-visible:ring-2 focus-visible:ring-active",
                  on ? "bg-container text-primary shadow-sm ring-1 ring-inset ring-[var(--sem-stroke-muted)]" : "text-tertiary hover:text-secondary",
                )}
              >
                <AppIcon name={t === "dark" ? "themeDark" : "themeLight"} size="sm" />
                {t === "dark" ? "Dark" : "Light"}
              </button>
            );
          })}
        </div>
      </Card>

      <Card className="p-4">
        <SectionHeader title="Password" subtitle="Change the password for your Drishti account." />
        <ChangePasswordForm />
      </Card>

      <Card className="p-4">
        <SectionHeader title="Multi-factor authentication" subtitle="Use an authenticator app to protect this account." />
        <MfaManager enabled={mfaEnabled} loading={mfaStatusLoading} statusError={mfaStatusError} />
      </Card>

      <Card className="p-4">
        <SectionHeader title="Sessions" subtitle="Review and revoke sessions signed in to this account." />
        <SessionsManager />
      </Card>
    </div>
  );
}

function ChangePasswordForm() {
  const changePassword = useChangePassword();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (newPassword.length < 10) { setError("New password must be at least 10 characters."); return; }
    try {
      await changePassword.mutateAsync({ currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      notify.success("Password changed");
    } catch (cause) {
      setError(describeApiError(toApiError(cause)).message);
    }
  };

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block">
        <span className="mb-1 block text-body-sm text-secondary">Current password</span>
        <Input type="password" autoComplete="current-password" value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} className="w-full" disabled={changePassword.isPending} />
      </label>
      <label className="block">
        <span className="mb-1 block text-body-sm text-secondary">New password</span>
        <Input type="password" autoComplete="new-password" value={newPassword} onChange={event => setNewPassword(event.target.value)} className="w-full" disabled={changePassword.isPending} />
      </label>
      {error && <p role="alert" className="text-body-sm text-feedback-error sm:col-span-2">{error}</p>}
      <div className="sm:col-span-2">
        <Btn variant="outline" onClick={() => void submit()} disabled={changePassword.isPending || !currentPassword || !newPassword}>
          {changePassword.isPending ? "Changing…" : "Change password"}
        </Btn>
      </div>
    </div>
  );
}

function MfaManager({ enabled, loading, statusError }: { enabled: boolean | undefined; loading: boolean; statusError?: string }) {
  const start = useStartMfaEnrollment();
  const confirm = useConfirmMfaEnrollment();
  const disable = useDisableMfa();
  const [enrollment, setEnrollment] = useState<{ secret: string; qrCodeDataUrl: string } | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [localEnabled, setLocalEnabled] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const state = localEnabled ?? enabled;

  const begin = async () => {
    setError(null);
    try {
      const result = await start.mutateAsync();
      setEnrollment({ secret: result.secret, qrCodeDataUrl: result.qrCodeDataUrl });
      start.reset();
    } catch (cause) {
      setError(describeApiError(toApiError(cause)).message);
    }
  };

  const verify = async () => {
    setError(null);
    try {
      const result = await confirm.mutateAsync({ code });
      setRecoveryCodes(result.recoveryCodes);
      confirm.reset();
      setEnrollment(null);
      setCode("");
      setLocalEnabled(true);
      notify.success("Multi-factor authentication enabled");
    } catch (cause) {
      setError(describeApiError(toApiError(cause)).message);
    }
  };

  const turnOff = async () => {
    setError(null);
    try {
      await disable.mutateAsync({ password, code });
      setPassword("");
      setCode("");
      setLocalEnabled(false);
      notify.success("Multi-factor authentication disabled");
    } catch (cause) {
      setError(describeApiError(toApiError(cause)).message);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-body-sm text-secondary">Status</span>
        {loading ? <Badge tone="muted">Checking…</Badge> : state === undefined ? <Badge tone="warning">Unavailable</Badge> : <Badge tone={state ? "success" : "muted"}>{state ? "Enabled" : "Not enabled"}</Badge>}
      </div>
      {state === undefined && !loading && (
        <p className="text-caption text-tertiary">
          {statusError ?? "The API does not expose MFA status for this role."} The server validates enrollment and disable requests.
        </p>
      )}
      {!loading && state !== true && !enrollment && (
        <Btn variant="outline" onClick={() => void begin()} disabled={start.isPending}>
          {start.isPending ? "Starting setup…" : "Set up authenticator"}
        </Btn>
      )}
      {enrollment && (
        <div className="max-w-lg space-y-3 rounded-lg border border-muted p-3">
          <p className="text-body-sm text-secondary">Scan this QR code in your authenticator app, then enter its current code.</p>
          <img src={enrollment.qrCodeDataUrl} alt="Authenticator setup QR code" className="h-44 w-44 border border-muted bg-white p-2" />
          <p className="text-caption text-tertiary">Manual setup key</p>
          <code className="block select-all break-all text-body-sm text-primary">{enrollment.secret}</code>
          <label className="block max-w-xs">
            <span className="mb-1 block text-body-sm text-secondary">Authenticator code</span>
            <Input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={event => setCode(event.target.value)} className="w-full" />
          </label>
          <Btn variant="primary" onClick={() => void verify()} disabled={confirm.isPending || !code.trim()}>
            {confirm.isPending ? "Verifying…" : "Verify and enable"}
          </Btn>
        </div>
      )}
      {!loading && state !== false && !enrollment && (
        <div className="max-w-lg space-y-2 border-t border-muted pt-3">
          <p className="text-body-sm text-secondary">Disable MFA with your password and a current authenticator code.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Input type="password" autoComplete="current-password" aria-label="Password to disable MFA" placeholder="Password" value={password} onChange={event => setPassword(event.target.value)} />
            <Input inputMode="numeric" autoComplete="one-time-code" aria-label="Code to disable MFA" placeholder="Authenticator code" value={code} onChange={event => setCode(event.target.value)} />
          </div>
          <Btn variant="outline" onClick={() => void turnOff()} disabled={disable.isPending || !password || !code.trim()}>
            {disable.isPending ? "Disabling…" : "Disable MFA"}
          </Btn>
        </div>
      )}
      {error && <p role="alert" className="text-body-sm text-feedback-error">{error}</p>}
      {recoveryCodes && (
        <Modal open onClose={() => setRecoveryCodes(null)} title="Save recovery codes" size="md">
          <p className="text-body-sm text-secondary">These codes are shown once. Store them somewhere secure.</p>
          <ul className="mt-3 grid grid-cols-2 gap-2">
            {recoveryCodes.map(item => <li key={item}><code className="block rounded border border-muted p-2 text-body-sm">{item}</code></li>)}
          </ul>
          <div className="mt-4 flex justify-end"><Btn variant="primary" onClick={() => setRecoveryCodes(null)}>Done</Btn></div>
        </Modal>
      )}
    </div>
  );
}

function SessionsManager() {
  const sessions = useAuthSessions();
  const revoke = useRevokeAuthSession();
  const revokeOthers = useRevokeOtherSessions();
  const [revokeOthersOpen, setRevokeOthersOpen] = useState(false);
  const liveSessions = (sessions.data ?? []).filter(session => new Date(session.expiresAt).getTime() > Date.now());

  return (
    <div>
      {sessions.isLoading ? (
        <p role="status" className="text-body-sm text-tertiary">Loading sessions…</p>
      ) : sessions.isError ? (
        <p role="alert" className="text-body-sm text-feedback-error">Sessions unavailable: {sessions.error?.message}</p>
      ) : liveSessions.length === 0 ? (
        <p className="text-body-sm text-tertiary">No active sessions returned.</p>
      ) : (
        <ul className="divide-y divide-muted">
          {liveSessions.map(session => (
            <li key={session.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <span className="flex items-center gap-2">
                <span className="text-body-sm text-primary">Session {session.id}</span>
                {session.current && <Badge tone="success">This device</Badge>}
                <span className="text-caption text-tertiary">Expires {new Date(session.expiresAt).toLocaleDateString(LOCALE, DATE_OPTIONS)}</span>
              </span>
              {!session.current && (
                <Btn variant="outline" disabled={revoke.isPending} onClick={() => revoke.mutate(session.id, { onError: notifyApiError })}>Revoke</Btn>
              )}
            </li>
          ))}
        </ul>
      )}
      {liveSessions.filter(session => !session.current).length > 0 && (
        <div className="mt-3">
          <Btn variant="outline" onClick={() => setRevokeOthersOpen(true)}>Sign out other devices</Btn>
        </div>
      )}
      {revokeOthersOpen && (
        <Modal open onClose={() => setRevokeOthersOpen(false)} title="Sign out other devices" size="sm">
          <p className="text-body-sm text-secondary">Other active sessions will need to sign in again.</p>
          <div className="mt-4 flex justify-end gap-2">
            <Btn variant="outline" onClick={() => setRevokeOthersOpen(false)}>Cancel</Btn>
            <Btn variant="danger" disabled={revokeOthers.isPending} onClick={() => revokeOthers.mutate(undefined, { onSuccess: () => { notify.success("Other sessions revoked"); setRevokeOthersOpen(false); }, onError: notifyApiError })}>
              {revokeOthers.isPending ? "Signing out…" : "Confirm"}
            </Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}
