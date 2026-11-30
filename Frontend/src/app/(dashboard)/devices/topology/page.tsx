"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ErrorBanner, Panel, PanelHead, StateBlock } from "@/components/ui";
import { useResource } from "@/hooks/useResource";
import { listDevices } from "@/lib/api/services";
import type { ApiError, Device } from "@/lib/types";

const WIDTH = 900;
const HEIGHT = 560;
const CENTER_X = WIDTH / 2;
const CENTER_Y = HEIGHT / 2;
const RADIUS = 205;

type VisualState = "incident" | "offline" | "normal";

/** Visual grouping only; all underlying values come from the device record. */
function visualState(device: Device): VisualState {
  if (device.incidentCount > 0) return "incident";
  if (device.status !== "ONLINE") return "offline";
  return "normal";
}

export default function TopologyPage() {
  const router = useRouter();
  const { data, loading, error, reload } = useResource(() => listDevices({ pageSize: 100 }), []);
  const devices = data?.items ?? [];

  function openDevice(id: string) {
    router.push(`/devices/${id}?from=topology`);
  }

  return (
    <div className="page">
      <div className="back-bar"><Link href="/devices" className="table-link">← All devices</Link></div>
      <div className="page-head">
        <div>
          <div className="eyebrow">ASSET RELATIONSHIPS</div>
          <h2>Device topology</h2>
          <p>Demo connections from each registered device to the ingest topic. Select a node to open its device record.</p>
        </div>
      </div>

      <Panel>
        <PanelHead
          title="Inventory graph"
          subtitle={`${devices.length} device nodes · links derived from the demo topic namespace`}
        />
        <ErrorBanner error={error as ApiError | null} onRetry={reload} />
        {loading && !data ? (
          <StateBlock kind="loading" />
        ) : devices.length === 0 ? (
          <StateBlock kind="empty" title="No devices to map" action={<Link href="/devices" className="btn">Back to devices</Link>} />
        ) : (
          <>
            <div className="topo-wrap">
              <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="topo-svg" role="img" aria-label="Device topology graph">
                {devices.map((device, index) => {
                  const angle = (index / devices.length) * Math.PI * 2 - Math.PI / 2;
                  const x = CENTER_X + RADIUS * Math.cos(angle);
                  const y = CENTER_Y + RADIUS * Math.sin(angle);
                  const state = visualState(device);
                  return (
                    <line
                      key={`link-${device.id}`}
                      x1={CENTER_X} y1={CENTER_Y} x2={x} y2={y}
                      className={`topo-link topo-link--${state}${device.simulationState === "QUARANTINED" ? " topo-link--quarantined" : ""}`}
                    />
                  );
                })}

                <g className="topo-hub">
                  <circle cx={CENTER_X} cy={CENTER_Y} r={34} />
                  <text x={CENTER_X} y={CENTER_Y - 4} textAnchor="middle">INGEST</text>
                  <text x={CENTER_X} y={CENTER_Y + 12} textAnchor="middle" className="topo-hub-sub">iot-ingest-topic</text>
                </g>

                {devices.map((device, index) => {
                  const angle = (index / devices.length) * Math.PI * 2 - Math.PI / 2;
                  const x = CENTER_X + RADIUS * Math.cos(angle);
                  const y = CENTER_Y + RADIUS * Math.sin(angle);
                  const state = visualState(device);
                  const quarantined = device.simulationState === "QUARANTINED";
                  return (
                    <g
                      key={device.id}
                      role="link"
                      tabIndex={0}
                      aria-label={`Open ${device.deviceName}`}
                      onClick={() => openDevice(device.id)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          openDevice(device.id);
                        }
                      }}
                    >
                      <title>{`${device.deviceName} · ${device.ipAddress} · ${device.status}`}</title>
                      <circle
                        cx={x} cy={y} r={14}
                        className={`topo-node topo-node--${state}${quarantined ? " topo-node--quarantined" : ""}`}
                      />
                      <text x={x} y={y + 4} textAnchor="middle" className="topo-node-label">{device.id}</text>
                      <text x={x} y={y + 29} textAnchor="middle" className="topo-node-name">{device.deviceName.split(" · ")[0]}</text>
                      <text x={x} y={y + 42} textAnchor="middle" className="topo-node-ip">{device.ipAddress}</text>
                    </g>
                  );
                })}
              </svg>
            </div>
            <div className="topo-legend">
              <span><i className="topo-dot topo-dot--normal" />Normal · online</span>
              <span><i className="topo-dot topo-dot--offline" />Offline / other status</span>
              <span><i className="topo-dot topo-dot--incident" />Linked to an incident</span>
              <span><i className="topo-dot topo-dot--quarantined" />Quarantined · dashed ring</span>
            </div>
          </>
        )}
      </Panel>
    </div>
  );
}
