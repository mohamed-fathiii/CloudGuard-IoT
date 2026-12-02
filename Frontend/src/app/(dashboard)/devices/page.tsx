"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { DeviceTable } from "@/components/Tables";
import { ErrorBanner, Field, Modal, Pager, Panel, PanelHead, StateBlock } from "@/components/ui";
import { useResource } from "@/hooks/useResource";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { createDevice, listDeviceTypes, listDevices, normalizeDeviceType, scanNetwork, toError, USE_MOCK } from "@/lib/api/services";
import { formatDate, humanize } from "@/lib/format";
import type { ApiError, DeviceType, Environment, NetworkScanResult } from "@/lib/types";

const ENVIRONMENTS: Environment[] = ["SIMULATION", "TESTING", "DEVELOPMENT", "STAGING", "PRODUCTION"];

function isValidIp(value: string): boolean {
  const ip = value.trim();
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) {
    return ip.split(".").every((octet) => octet.length > 0 && Number(octet) <= 255);
  }
  return /^[0-9a-fA-F:]+$/.test(ip) && ip.includes(":");
}

export default function DevicesPage() {
  const { can, session } = useAuth();
  const { notify } = useToast();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [simulationState, setSimulationState] = useState("ALL");
  const [risk, setRisk] = useState("ALL");
  const [sort, setSort] = useState("risk-desc");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [lastScan, setLastScan] = useState<NetworkScanResult | null>(null);
  const [formError, setFormError] = useState("");
  const [deviceTypes, setDeviceTypes] = useState<string[]>(() => listDeviceTypes());
  const [form, setForm] = useState({
    deviceName: "", deviceType: "SENSOR" as DeviceType, customType: "", ipAddress: "",
    model: "", environment: "SIMULATION" as Environment, location: "", isSimulated: true,
  });

  const { data, loading, error, reload } = useResource(
    () => listDevices({ search, status, simulationState, risk, sort, page, pageSize: 10 }),
    [search, status, simulationState, risk, sort, page],
  );

  function resetFilters() {
    setSearch(""); setStatus("ALL"); setSimulationState("ALL"); setRisk("ALL"); setSort("risk-desc"); setPage(1);
  }

  async function runNetworkScan() {
    setScanning(true);
    try {
      const result = await scanNetwork(session?.user.email ?? "demo");
      setLastScan(result);
      if (result.added > 0) {
        // Discovered devices start at risk 0, so surface them instead of leaving
        // them at the bottom of the default risk-sorted list.
        setSearch(""); setStatus("ALL"); setSimulationState("ALL"); setRisk("ALL"); setSort("seen-desc"); setPage(1);
      }
      notify(
        result.added > 0
          ? `Scan complete · ${result.added} new device${result.added === 1 ? "" : "s"} added.`
          : `Scan complete · ${result.found} detected, no new devices.`,
      );
      reload();
    } catch (cause) {
      notify(toError(cause).message, "error");
    } finally {
      setScanning(false);
    }
  }

  async function submitDevice(event: FormEvent) {
    event.preventDefault();
    const customType = normalizeDeviceType(form.customType);
    if (form.deviceName.trim().length < 3) { setFormError("Device name must be at least 3 characters."); return; }
    if (form.deviceType === "OTHER" && customType.length < 2) { setFormError("Type a name for the new device type."); return; }
    if (!isValidIp(form.ipAddress)) { setFormError("Enter a valid IPv4 or IPv6 address."); return; }
    if (!form.model.trim()) { setFormError("Model is required."); return; }
    if (!form.location.trim()) { setFormError("Location is required."); return; }
    setBusy(true); setFormError("");
    try {
      const resolvedType: DeviceType = form.deviceType === "OTHER" ? customType : form.deviceType;
      const created = await createDevice({
        deviceName: form.deviceName.trim(),
        deviceType: resolvedType,
        ipAddress: form.ipAddress.trim(),
        model: form.model.trim(),
        environment: form.environment,
        location: form.location.trim(),
        isSimulated: form.isSimulated,
      }, session?.user.email ?? "demo");
      notify(`Device ${created.id} registered in the demo inventory.`);
      setDeviceTypes(listDeviceTypes());
      setOpen(false);
      setForm({ deviceName: "", deviceType: "SENSOR", customType: "", ipAddress: "", model: "", environment: "SIMULATION", location: "", isSimulated: true });
      reload();
    } catch (cause) {
      setFormError(toError(cause).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">ASSET INVENTORY</div>
          <h2>Devices</h2>
          <p>Search, filter and inspect the registered IoT devices. Scan network discovers devices through the backend and adds them to this inventory and the topology.</p>
        </div>
        <div className="page-actions">
          <Link href="/devices/topology" className="btn">See topology</Link>
          {can("manageDevices") ? (
            <>
              <button
                className="btn"
                onClick={runNetworkScan}
                disabled={scanning}
                title="Calls POST /api/v1/devices/scan. Demo mode simulates discovery; it does not scan your real network."
              >
                {scanning ? "Scanning…" : "Scan network"}
              </button>
              <button className="btn btn-primary" onClick={() => setOpen(true)} disabled={scanning}>+ Register device</button>
            </>
          ) : (
            <span className="toolbar-note">Scanning and registering devices requires the Administrator role.</span>
          )}
        </div>
      </div>

      <div className="panel">
        <div className="filter-row">
          <input className="input" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search name, ID, model…" aria-label="Search devices" />
          <select className="select" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Filter by device status">
            <option value="ALL">Any status</option>
            {["ONLINE", "OFFLINE", "COMPROMISED", "MAINTENANCE", "DECOMMISSIONED"].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select className="select" value={simulationState} onChange={(e) => { setSimulationState(e.target.value); setPage(1); }} aria-label="Filter by simulation state">
            <option value="ALL">Any simulation state</option>
            <option value="OPERATIONAL">Operational</option>
            <option value="QUARANTINED">Quarantined</option>
          </select>
          <select className="select" value={risk} onChange={(e) => { setRisk(e.target.value); setPage(1); }} aria-label="Filter by risk band">
            <option value="ALL">Any risk</option>
            <option value="LOW">Low · 0–29</option>
            <option value="MEDIUM">Medium · 30–59</option>
            <option value="HIGH">High · 60–79</option>
            <option value="CRITICAL">Critical · 80–100</option>
          </select>
          <select className="select" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort devices">
            <option value="risk-desc">Risk: high to low</option>
            <option value="risk-asc">Risk: low to high</option>
            <option value="name-asc">Name: A–Z</option>
            <option value="name-desc">Name: Z–A</option>
            <option value="seen-desc">Last seen: newest</option>
          </select>
          <div className="filter-spacer" />
          <button className="btn btn-sm btn-quiet" onClick={resetFilters}>Clear filters</button>
        </div>

        {lastScan && (
          <div className="notice info" role="status" style={{ marginBottom: 12 }}>
            Last scan {formatDate(lastScan.scannedAt)} UTC · {lastScan.found} detected · {lastScan.added} added · {lastScan.skipped} already known.
            {USE_MOCK ? " Demo mode: simulated discovery, no packets were sent to your network." : ""}
          </div>
        )}

        <ErrorBanner error={error as ApiError | null} onRetry={reload} />
        {loading && !data ? <StateBlock kind="loading" /> : data && data.items.length > 0 ? (
          <>
            <DeviceTable devices={data.items} />
            <Pager page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
          </>
        ) : <StateBlock kind="empty" title="No devices match these filters" action={<button className="btn" onClick={resetFilters}>Clear filters</button>} />}
      </div>

      {open && (
        <Modal
          title="Register device"
          subtitle="Adds a synthetic device to the demo inventory. No cloud API call is made."
          onClose={() => setOpen(false)}
          footer={<>
            <button className="btn" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
            <button className="btn btn-primary" onClick={submitDevice} disabled={busy}>{busy ? "Registering…" : "Register device"}</button>
          </>}
        >
          {formError && <div className="notice danger" role="alert">{formError}</div>}
          <Field label="Device name">
            <input className="input" value={form.deviceName} onChange={(e) => setForm({ ...form, deviceName: e.target.value })} placeholder="e.g. SIM-11 · dev-110" />
          </Field>
          <div className="row" style={{ gap: 12 }}>
            <div style={{ flex: 1 }}><Field label="Device type">
              <div className="select-wrap"><select className="select" value={form.deviceType} onChange={(e) => setForm({ ...form, deviceType: e.target.value as DeviceType, customType: "" })}>{deviceTypes.map((t) => <option key={t} value={t}>{humanize(t)}</option>)}</select></div>
            </Field></div>
            <div style={{ flex: 1 }}><Field label="Environment">
              <div className="select-wrap"><select className="select" value={form.environment} onChange={(e) => setForm({ ...form, environment: e.target.value as Environment })}>{ENVIRONMENTS.map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
            </Field></div>
          </div>
          <Field label="IP address">
            <input className="input" value={form.ipAddress} onChange={(e) => setForm({ ...form, ipAddress: e.target.value })} placeholder="e.g. 192.0.2.30 (IPv4 or IPv6)" />
          </Field>
          {form.deviceType === "OTHER" && (
            <Field label="New device type" hint="Saved as a reusable type. e.g. Smart Meter becomes SMART_METER.">
              <input className="input" value={form.customType} onChange={(e) => setForm({ ...form, customType: e.target.value })} placeholder="e.g. Smart Meter" />
            </Field>
          )}
          <Field label="Model"><input className="input" value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} placeholder="Hardware or simulation profile" /></Field>
          <Field label="Location"><input className="input" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="Lab, site or Simulator" /></Field>
          <label className="check-row"><input type="checkbox" checked={form.isSimulated} onChange={(e) => setForm({ ...form, isSimulated: e.target.checked })} /> <span>Simulated device</span></label>
        </Modal>
      )}
    </div>
  );
}
