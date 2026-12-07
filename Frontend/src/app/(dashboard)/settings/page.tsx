"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Field, KeyValue, Modal, Panel, PanelHead, StateBlock } from "@/components/ui";
import { SimpleConfirmDialog } from "@/components/ConfirmDialog";
import { useResource } from "@/hooks/useResource";
import { useAuth, ROLE_LABELS } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import {
  deactivateUser,
  getDetectionRules,
  getSettings,
  inviteUser,
  listUsers,
  resendUserInvitation,
  toError,
  updateSettings,
  updateUser,
  USE_MOCK,
} from "@/lib/api/services";
import { formatDate } from "@/lib/format";
import type { Role, SystemSettings, User } from "@/lib/types";

type Tab = "Administrator Profile" | "User Management" | "Notifications" | "Security Policies" | "Device Policies" | "Data Retention" | "Integrations" | "System Configuration";
const TABS: Tab[] = ["Administrator Profile", "User Management", "Notifications", "Security Policies", "Device Policies", "Data Retention", "Integrations", "System Configuration"];

export default function SettingsPage() {
  const { can, session } = useAuth();
  const { notify } = useToast();
  const [tab, setTab] = useState<Tab>("Administrator Profile");
  const [profile, setProfile] = useState({ name: session?.user.name ?? "Administrator", email: session?.user.email ?? "admin@example.com" });
  const [notifications, setNotifications] = useState({ critical: true, high: true, incidents: true, responses: false });
  const [allowlist, setAllowlist] = useState("");
  const [environment, setEnvironment] = useState("PRODUCTION");

  useEffect(() => {
    try {
      const n = localStorage.getItem("cg.notifications");
      if (n) setNotifications(JSON.parse(n));
      const e = localStorage.getItem("cg.environment");
      if (e) setEnvironment(e);
    } catch {}
  }, []);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invite, setInvite] = useState({ name: "", email: "", role: "VIEWER" as Role });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editDraft, setEditDraft] = useState({ name: "", email: "", role: "VIEWER" as Role });
  const [editError, setEditError] = useState("");
  const [deactivateTarget, setDeactivateTarget] = useState<User | null>(null);
  const [userActionBusy, setUserActionBusy] = useState(false);

  const { data, loading, error, reload, setData } = useResource(async () => {
    const [settings, rules] = await Promise.all([getSettings(), getDetectionRules()]);
    return { settings, rules };
  }, []);

  const {
    data: users,
    loading: usersLoading,
    error: usersError,
    reload: reloadUsers,
    setData: setUsers,
  } = useResource(listUsers, []);

  if (!can("changeSettings")) {
    return (
      <div className="page">
        <div className="page-head"><div><div className="eyebrow">SYSTEM CONFIGURATION</div><h2>Settings</h2><p>Console and platform configuration.</p></div></div>
        <Panel><StateBlock kind="denied" description="Only the Administrator role may change settings. Switch roles from the user menu to inspect this view." /></Panel>
      </div>
    );
  }

  if (loading && !data) return <div className="page"><Panel><StateBlock kind="loading" /></Panel></div>;
  if (error || !data) return <div className="page"><Panel><StateBlock kind="error" title="Settings could not be loaded" action={<button className="btn" onClick={reload}>Try again</button>} /></Panel></div>;

  const settings = data.settings;

  function patch(next: Partial<SystemSettings>, message: string) {
    setBusy(true);
    updateSettings(next, session?.user.email ?? "user")
      .then((updated) => { setData({ ...data!, settings: updated }); notify(message); })
      .catch((cause) => notify(toError(cause).message, "error"))
      .finally(() => setBusy(false));
  }

  async function submitInvite(event: FormEvent) {
    event.preventDefault();
    if (invite.name.trim().length < 3 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invite.email)) {
      setFormError("Enter a name of at least 3 characters and a valid email address.");
      return;
    }
    setBusy(true); setFormError("");
    try {
      const created = await inviteUser({ ...invite, name: invite.name.trim() }, session?.user.email ?? "user");
      setUsers((previous) => [...(previous ?? []), { ...created, invitationPending: true }]);
      setInviteOpen(false);
      setInvite({ name: "", email: "", role: "VIEWER" });
      notify(
        USE_MOCK
          ? `Demo invitation recorded for ${created.email}. No email was sent.`
          : `Invitation email sent to ${created.email}.`,
      );
    } catch (cause) {
      const error = toError(cause);

      if (!USE_MOCK && error.status === 503) {
        setInviteOpen(false);
        setInvite({ name: "", email: "", role: "VIEWER" });
        setFormError("");

        try {
          const refreshedUsers = await listUsers();
          setUsers(refreshedUsers);
          notify(
            "The account was created, but the invitation email could not be sent. Use Resend Invitation from the user list.",
            "error",
          );
        } catch {
          notify(
            "The account may have been created, but the user list could not be refreshed. Refresh the page before retrying.",
            "error",
          );
        }
      } else {
        setFormError(error.message);
      }
    } finally {
      setBusy(false);
    }
  }

  async function saveUserEdit() {
    if (!editingUser) return;

    const name = editDraft.name.trim();
    const email = editDraft.email.trim();

    if (name.length < 3 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setEditError("Enter a name of at least 3 characters and a valid email address.");
      return;
    }

    setUserActionBusy(true);
    setEditError("");

    try {
      const updated = await updateUser(
        editingUser.id,
        { name, email, role: editDraft.role },
        session?.user.email ?? "user",
      );
      setUsers((previous) => (previous ?? []).map((user) => user.id === updated.id ? updated : user));
      setEditingUser(null);
      notify(`User ${updated.email} updated successfully.`);
    } catch (cause) {
      setEditError(toError(cause).message);
    } finally {
      setUserActionBusy(false);
    }
  }

  async function confirmUserDeactivation() {
    if (!deactivateTarget) return;

    setUserActionBusy(true);
    try {
      const updated = await deactivateUser(
        deactivateTarget.id,
        session?.user.email ?? "user",
      );
      setUsers((previous) => (previous ?? []).map((user) => user.id === updated.id ? updated : user));
      setDeactivateTarget(null);
      notify(`Account ${updated.email} deactivated.`);
    } catch (cause) {
      notify(toError(cause).message, "error");
    } finally {
      setUserActionBusy(false);
    }
  }

  async function handleResendInvitation(user: User) {
    setUserActionBusy(true);
    try {
      await resendUserInvitation(user.id, session?.user.email ?? "user");
      notify(
        USE_MOCK
          ? `Demo invitation recorded for ${user.email}. No email was sent.`
          : `Invitation email sent to ${user.email}.`,
      );
    } catch (cause) {
      notify(toError(cause).message, "error");
    } finally {
      setUserActionBusy(false);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">SYSTEM CONFIGURATION</div>
          <h2>Settings</h2>
          <p>Manage console settings, users, and integrations.</p>
        </div>
        <div className="page-actions"><span className="chip plain">ADMINISTRATOR ACCESS</span></div>
      </div>

      <div className="tabs" role="tablist" aria-label="Settings sections">
        {TABS.map((name) => (
          <button key={name} role="tab" aria-selected={tab === name} className={`tab ${tab === name ? "active" : ""}`} onClick={() => setTab(name)}>{name}</button>
        ))}
      </div>

      <div style={{ marginTop: 16, maxWidth: 920 }}>
        <Panel>
          <PanelHead title={tab} subtitle="CloudGuard IoT console" />
          <div className="panel-body stack" style={{ gap: 14 }}>

            {tab === "Administrator Profile" && (
              <>
                <Field label="Name"><input className="input" value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} /></Field>
                <Field label="Email"><input className="input" value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} /></Field>
                <Field label="Role" hint="Role is managed by M1 authentication and server-side RBAC."><input className="input" value={ROLE_LABELS[session?.user.role ?? "ADMINISTRATOR"]} disabled /></Field>
                <div><button className="btn btn-primary" disabled={busy} onClick={async () => {
                  if (!session?.user.id) { notify("No active user session.", "error"); return; }
                  setBusy(true);
                  try {
                    await updateUser(session.user.id, { name: profile.name.trim(), email: profile.email.trim(), role: session.user.role }, session.user.email);
                    notify("Profile saved.");
                  } catch (cause) {
                    notify(toError(cause).message, "error");
                  } finally { setBusy(false); }
                }}>Save profile</button></div>
              </>
            )}

            {tab === "User Management" && (
              <>
                <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                  <span className="toolbar-note">
                    {usersLoading ? "Loading accounts…" : `${users?.length ?? 0} user accounts`}
                  </span>
                  <div className="row">
                    <button className="btn btn-sm" onClick={reloadUsers} disabled={usersLoading}>Refresh</button>
                    <button className="btn btn-sm btn-primary" onClick={() => { setFormError(""); setInviteOpen(true); }}>Invite user</button>
                  </div>
                </div>

                {usersError && (
                  <div className="notice danger" role="alert">
                    Could not load users: {usersError.message}
                    <button className="btn btn-sm" style={{ marginLeft: 10 }} onClick={reloadUsers}>Try again</button>
                  </div>
                )}

                {usersLoading && !users && <StateBlock kind="loading" />}

                {!usersLoading && !usersError && users?.length === 0 && (
                  <StateBlock kind="empty" title="No users found" description="Invite a user to create the first account." />
                )}

                {users && users.length > 0 && (
                  <div className="table-scroll">
                    <table className="data">
                      <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>State</th><th>Created</th><th>Actions</th></tr></thead>
                      <tbody>
                        {users.map((user: User) => (
                          <tr key={user.id}>
                            <td className="strong">{user.name}</td>
                            <td className="mono">{user.email}</td>
                            <td>{ROLE_LABELS[user.role]}</td>
                            <td><span className={`chip ${user.active ? "low" : "neutral"}`}>{user.active ? "ACTIVE" : "INACTIVE"}</span></td>
                            <td className="num">{formatDate(user.createdAt)}</td>
                            <td>
                              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                                <button
                                  className="btn btn-sm"
                                  disabled={userActionBusy}
                                  onClick={() => {
                                    setEditDraft({ name: user.name, email: user.email, role: user.role });
                                    setEditError("");
                                    setEditingUser(user);
                                  }}
                                >
                                  Edit
                                </button>
                                {user.active && user.invitationPending === true && (
                                  <button
                                    className="btn btn-sm"
                                    disabled={userActionBusy}
                                    onClick={() => handleResendInvitation(user)}
                                  >
                                    Resend invitation
                                  </button>
                                )}
                                {user.active && user.id !== session?.user.id && (
                                  <button
                                    className="btn btn-sm btn-danger"
                                    disabled={userActionBusy}
                                    onClick={() => setDeactivateTarget(user)}
                                  >
                                    Deactivate
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}

            {tab === "Notifications" && (
              <>
                {([
                  ["critical", "Critical alerts", "Events scoring 80–100."],
                  ["high", "High alerts", "Events scoring 60–79."],
                  ["incidents", "Incident updates", "Status and assignment changes."],
                  ["responses", "Response results", "Execution and recovery outcomes."],
                ] as const).map(([key, label, hint]) => (
                  <label className="check-row" key={key}>
                    <input type="checkbox" checked={notifications[key]} onChange={(e) => setNotifications({ ...notifications, [key]: e.target.checked })} />
                    <span><strong style={{ fontWeight: 500 }}>{label}</strong><span className="dim" style={{ display: "block", fontSize: 11 }}>{hint}</span></span>
                  </label>
                ))}
                <div><button className="btn btn-primary" onClick={() => { try { localStorage.setItem("cg.notifications", JSON.stringify(notifications)); notify("Notification preferences saved."); } catch { notify("Could not save preferences.", "error"); } }}>Save changes</button></div>
              </>
            )}

            {tab === "Security Policies" && (
              <>
                <div className="toolbar-note">Risk bands are fixed by decision D-07. They cannot be changed from this UI.</div>
                <KeyValue rows={Object.entries(settings.riskThresholds).map(([level, range]) => ({ label: level, value: <span className="mono">{range.min}–{range.max}</span> }))} />
                <Field label="Correlation window (minutes)" hint="Groups related events from the same identity into an incident. Default: 15.">
                  <input className="input" type="number" min={1} max={1440} value={settings.correlationWindowMinutes} onChange={(e) => setData({ ...data!, settings: { ...settings, correlationWindowMinutes: Number(e.target.value) } })} />
                </Field>
                <Field label="Response mode">
                  <div className="select-wrap"><select className="select" value={settings.responseMode} onChange={(e) => setData({ ...data!, settings: { ...settings, responseMode: e.target.value as SystemSettings["responseMode"] } })}>
                    <option value="APPROVAL_REQUIRED">Approval required</option>
                    <option value="GUARDED_AUTOMATIC">Guarded automatic (allowlisted, score ≥85)</option>
                  </select></div>
                </Field>
                <div className="notice info">Automatic isolation at score ≥85 is allowed only for allowlisted simulated targets. Scores 80–84 require approval. No unrestricted automatic isolation is possible.</div>
                <div><button className="btn btn-primary" disabled={busy} onClick={() => patch({ correlationWindowMinutes: settings.correlationWindowMinutes, responseMode: settings.responseMode }, "Security policy saved.")}>Save policy</button></div>
              </>
            )}

            {tab === "Device Policies" && (
              <>
                <Field label="Cooldown between response actions (minutes)" hint="Default 15 minutes in the prototype.">
                  <input className="input" type="number" min={0} max={1440} value={settings.cooldownMinutes} onChange={(e) => setData({ ...data!, settings: { ...settings, cooldownMinutes: Number(e.target.value) } })} />
                </Field>
                <Field label="Response allowlist" hint="Comma-separated device IDs. Requests against other targets are rejected before any action.">
                  <textarea className="textarea" value={allowlist || settings.allowedTargets.join(", ")} onChange={(e) => setAllowlist(e.target.value)} />
                </Field>
                <div className="chip-row">{settings.allowedTargets.map((target) => <span className="chip plain" key={target}>{target}</span>)}</div>
                <div className="notice info">Dry run is available for every action and makes no device or cloud state change.</div>
                <div><button className="btn btn-primary" disabled={busy} onClick={() => patch({ cooldownMinutes: settings.cooldownMinutes, allowedTargets: (allowlist || settings.allowedTargets.join(", ")).split(",").map((s) => s.trim()).filter(Boolean) }, "Device policy saved.")}>Save policy</button></div>
              </>
            )}

            {tab === "Data Retention" && (
              <>
                <Field label="Event and incident retention (days)">
                  <input className="input" type="number" min={1} max={3650} value={settings.retentionDays} onChange={(e) => setData({ ...data!, settings: { ...settings, retentionDays: Number(e.target.value) } })} />
                </Field>
                <div className="notice info">Audit records are append-only and retained independently of operational events. The backend must not allow UPDATE or DELETE on audit entries from the application role.</div>
                <div><button className="btn btn-primary" disabled={busy} onClick={() => patch({ retentionDays: settings.retentionDays }, "Retention policy saved.")}>Save retention</button></div>
              </>
            )}

            {tab === "Integrations" && (
              <>
                <Field label="AWS integration state">
                  <div className="select-wrap"><select className="select" value={settings.awsIntegration} onChange={(e) => setData({ ...data!, settings: { ...settings, awsIntegration: e.target.value as SystemSettings["awsIntegration"] } })}>
                    <option value="SIMULATED">Simulated (no live calls)</option>
                    <option value="NOT_CONNECTED">Not connected</option>
                  </select></div>
                </Field>
                <Field label="Simulator API key" hint="Secrets are configured server-side and must never be stored in this frontend or in fixtures.">
                  <input className="input" value="Configured server-side" disabled />
                </Field>
                <div className="notice info">AWS inventory is connected in read-only mode. Cloud resources are synced from the AWS account.</div>
                <div><button className="btn btn-primary" disabled={busy} onClick={() => patch({ awsIntegration: settings.awsIntegration }, "Integration state saved.")}>Save integration</button></div>
              </>
            )}

            {tab === "System Configuration" && (
              <>
                <KeyValue rows={[
                  { label: "Application", value: "CloudGuard IoT Security Console" },
                  { label: "API base path", value: <span className="mono">{process.env.NEXT_PUBLIC_API_BASE_URL ?? "/api/v1"}</span> },
                  { label: "Data source", value: <span className="mono">{process.env.NEXT_PUBLIC_USE_MOCK_DATA === "0" ? "LIVE API (ADAPTER)" : "DEMO FIXTURES"}</span> },
                  { label: "Detection rules", value: `${data.rules.length} prototype rules` },
                ]} />
                <Field label="Environment">
                  <div className="select-wrap"><select className="select" value={environment} onChange={(e) => setEnvironment(e.target.value)}>
                    {["SIMULATION", "DEVELOPMENT", "TESTING", "STAGING", "PRODUCTION"].map((e) => <option key={e} value={e}>{e}</option>)}
                  </select></div>
                </Field>
                <div><button className="btn btn-primary" onClick={() => { try { localStorage.setItem("cg.environment", environment); notify(`Environment selection (${environment}) saved.`); } catch { notify("Could not save configuration.", "error"); } }}>Save configuration</button></div>
              </>
            )}
          </div>
        </Panel>
      </div>

      {inviteOpen && (
        <Modal title="Invite user" subtitle={USE_MOCK ? "Demo mode: no email will be sent." : "An invitation email will be sent to the new user."} onClose={() => setInviteOpen(false)} footer={<>
          <button className="btn" onClick={() => setInviteOpen(false)} disabled={busy}>Cancel</button>
          <button className="btn btn-primary" onClick={submitInvite} disabled={busy}>{busy ? "Sending…" : "Send invitation"}</button>
        </>}>
          {formError && <div className="notice danger" role="alert">{formError}</div>}
          <Field label="Name"><input className="input" value={invite.name} onChange={(e) => setInvite({ ...invite, name: e.target.value })} /></Field>
          <Field label="Email"><input className="input" type="email" value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} /></Field>
          <Field label="Role">
            <div className="select-wrap"><select className="select" value={invite.role} onChange={(e) => setInvite({ ...invite, role: e.target.value as Role })}>
              {(Object.keys(ROLE_LABELS) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            </select></div>
          </Field>
        </Modal>
      )}

      {editingUser && (
        <Modal
          title="Edit user"
          subtitle={`Update account details for ${editingUser.email}.`}
          onClose={() => { if (!userActionBusy) setEditingUser(null); }}
          footer={
            <>
              <button className="btn" onClick={() => setEditingUser(null)} disabled={userActionBusy}>Cancel</button>
              <button className="btn btn-primary" onClick={saveUserEdit} disabled={userActionBusy}>
                {userActionBusy ? "Saving…" : "Save changes"}
              </button>
            </>
          }
        >
          {editError && <div className="notice danger" role="alert">{editError}</div>}
          <Field label="Name">
            <input className="input" value={editDraft.name} onChange={(e) => setEditDraft({ ...editDraft, name: e.target.value })} />
          </Field>
          <Field label="Email">
            <input className="input" type="email" value={editDraft.email} onChange={(e) => setEditDraft({ ...editDraft, email: e.target.value })} />
          </Field>
          <Field label="Role">
            <div className="select-wrap">
              <select className="select" value={editDraft.role} onChange={(e) => setEditDraft({ ...editDraft, role: e.target.value as Role })}>
                {(Object.keys(ROLE_LABELS) as Role[]).map((role) => (
                  <option key={role} value={role}>{ROLE_LABELS[role]}</option>
                ))}
              </select>
            </div>
          </Field>
        </Modal>
      )}

      {deactivateTarget && (
        <SimpleConfirmDialog
          title="Deactivate user account"
          message={`The account for ${deactivateTarget.email} will no longer be able to sign in. Existing audit history will be preserved. This action can be reviewed by an administrator.`}
          confirmLabel="Deactivate account"
          onCancel={() => { if (!userActionBusy) setDeactivateTarget(null); }}
          onConfirm={confirmUserDeactivation}
          busy={userActionBusy}
        />
      )}
    </div>
  );
}
