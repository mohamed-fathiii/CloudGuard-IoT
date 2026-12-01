"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ErrorBanner, Panel, PanelHead, StateBlock } from "@/components/ui";
import { useResource } from "@/hooks/useResource";
import { listDevices } from "@/lib/api/services";
import type { ApiError, Device } from "@/lib/types";

const WIDTH = 960;
const HEIGHT = 620;
const CENTER_X = WIDTH / 2;
const CENTER_Y = HEIGHT / 2;
const RADIUS_OUTER = 215;
const RADIUS_INNER = 135;
const NODE_R = 16;
/** Above this many devices, nodes alternate between two rings and labels show on hover/focus. */
const COMPACT_THRESHOLD = 14;

type VisualState = "incident" | "offline" | "normal";

/** Visual grouping only; all underlying values come from the device record. */
function visualState(device: Device): VisualState {
  if (device.incidentCount > 0) return "incident";
  if (device.status !== "ONLINE") return "offline";
  return "normal";
}

function truncate(text: string, max: number) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

const STYLES = `
.tp-stage {
  position: relative;
  margin: 4px 0 0;
  border-radius: 14px;
  overflow: hidden;
  background:
    radial-gradient(ellipse at 50% 50%, #12213d 0%, #0b1426 55%, #070d1a 100%);
  border: 1px solid #1c2b4a;
  box-shadow: inset 0 0 80px rgba(60, 120, 255, 0.08);
}
.tp-svg { display: block; width: 100%; height: auto; max-height: 680px; }
.tp-svg text { font-family: inherit; }

/* backdrop */
.tp-grid-line { stroke: #6f8fcf; stroke-opacity: 0.07; stroke-width: 1; }
.tp-orbit { fill: none; stroke: #6f8fcf; stroke-opacity: 0.16; stroke-width: 1; stroke-dasharray: 2 7; }
.tp-orbit--outer { stroke-opacity: 0.1; }

/* links */
.tp-link { stroke-width: 1.4; stroke-linecap: round; transition: stroke-opacity .2s, stroke-width .2s; }
.tp-link--normal { stroke: #35d6c4; stroke-opacity: 0.35; }
.tp-link--offline { stroke: #7d8aa3; stroke-opacity: 0.28; }
.tp-link--incident { stroke: #ff5c70; stroke-opacity: 0.5; }
.tp-link--quarantined { stroke-dasharray: 5 6; stroke: #b394ff; stroke-opacity: 0.55; }

.tp-flow { fill: none; stroke-width: 2.6; stroke-linecap: round; stroke-dasharray: 1 17; animation: tp-flow 1.9s linear infinite; }
.tp-flow--normal { stroke: #7bfff0; }
.tp-flow--incident { stroke: #ff9aa6; animation-duration: 1s; }
@keyframes tp-flow { from { stroke-dashoffset: 0; } to { stroke-dashoffset: 18; } }

/* hub */
.tp-hub-pulse { fill: none; stroke: #5b9bff; stroke-width: 1.5; transform-box: fill-box; transform-origin: center; animation: tp-pulse 3.6s ease-out infinite; }
.tp-hub-pulse--2 { animation-delay: 1.8s; }
@keyframes tp-pulse { 0% { transform: scale(1); opacity: .6; } 100% { transform: scale(2.1); opacity: 0; } }
.tp-hub-ring { fill: none; stroke: #5b9bff; stroke-opacity: 0.55; stroke-width: 1; stroke-dasharray: 3 6; transform-box: fill-box; transform-origin: center; animation: tp-spin 40s linear infinite; }
@keyframes tp-spin { to { transform: rotate(360deg); } }
.tp-hub-title { fill: #eaf2ff; font-size: 12px; font-weight: 700; letter-spacing: .14em; }
.tp-hub-sub { fill: #8fb2ee; font-size: 9px; }

/* nodes */
.tp-node-g { cursor: pointer; outline: none; transition: opacity .2s; }
.tp-node-halo { transition: r .2s, opacity .2s; opacity: .2; }
.tp-node-halo--normal { fill: #35d6c4; }
.tp-node-halo--offline { fill: #7d8aa3; opacity: .12; }
.tp-node-halo--incident { fill: #ff5c70; opacity: .3; animation: tp-alert 1.8s ease-in-out infinite; }
@keyframes tp-alert { 0%, 100% { opacity: .15; } 50% { opacity: .42; } }
.tp-node-body { stroke-width: 2; transition: stroke-width .2s; }
.tp-node-body--normal { fill: #0d2a33; stroke: #35d6c4; }
.tp-node-body--offline { fill: #151d2e; stroke: #7d8aa3; }
.tp-node-body--incident { fill: #3a1420; stroke: #ff5c70; }
.tp-node-quarantine { fill: none; stroke: #b394ff; stroke-width: 1.6; stroke-dasharray: 3.5 3.5; }
.tp-focus { fill: none; stroke: #ffffff; stroke-width: 2; opacity: 0; }
.tp-node-g:focus-visible .tp-focus { opacity: .9; }
.tp-node-id { fill: #eaf6ff; font-weight: 700; pointer-events: none; }
.tp-node-g:hover .tp-node-body, .tp-node-g.is-active .tp-node-body { stroke-width: 3; }
.tp-node-g:hover .tp-node-halo, .tp-node-g.is-active .tp-node-halo { opacity: .45; }

/* labels */
.tp-label { pointer-events: none; transition: opacity .2s; paint-order: stroke; stroke: #0a1325; stroke-width: 4px; stroke-linejoin: round; }
.tp-label-name { fill: #e4edff; font-size: 12.5px; font-weight: 600; }
.tp-label-ip { fill: #7e95bf; font-size: 10.5px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.tp-stage--compact .tp-label { opacity: 0; }
.tp-stage--compact .tp-node-g:hover .tp-label,
.tp-stage--compact .tp-node-g.is-active .tp-label { opacity: 1; }

/* focus mode: dim everything except the hovered/focused device */
.tp-svg--focus .tp-node-g:not(.is-active) { opacity: .4; }
.tp-svg--focus .tp-link:not(.is-active) { stroke-opacity: .1; }
.tp-svg--focus .tp-flow:not(.is-active) { opacity: .15; }
.tp-link.is-active { stroke-opacity: .95; stroke-width: 2.2; }

/* legend */
.tp-legend { display: flex; flex-wrap: wrap; gap: 8px; padding: 12px 4px 2px; }
.tp-legend-item { display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px; border-radius: 999px; font-size: 12.5px; background: #0f1a30; border: 1px solid #1f3053; color: #c9d8f5; }
.tp-legend-item b { font-weight: 700; color: #fff; margin-left: 2px; }
.tp-dot { width: 10px; height: 10px; border-radius: 50%; display: inline-block; flex: none; }
.tp-dot--normal { background: #35d6c4; box-shadow: 0 0 8px #35d6c4; }
.tp-dot--offline { background: #7d8aa3; }
.tp-dot--incident { background: #ff5c70; box-shadow: 0 0 8px #ff5c70; }
.tp-dot--quarantined { background: transparent; border: 2px dashed #b394ff; }

@media (prefers-reduced-motion: reduce) {
  .tp-flow, .tp-hub-pulse, .tp-hub-ring, .tp-node-halo--incident { animation: none; }
  .tp-flow { stroke-dasharray: none; stroke-opacity: 0; }
}
`;

export default function TopologyPage() {
  const router = useRouter();
  const { data, loading, error, reload } = useResource(() => listDevices({ pageSize: 100 }), []);
  const devices = useMemo(() => data?.items ?? [], [data]);
  const [activeId, setActiveId] = useState<string | null>(null);

  const compact = devices.length > COMPACT_THRESHOLD;

  const nodes = useMemo(() => {
    const total = devices.length;
    return devices.map((device, index) => {
      const angle = (index / total) * Math.PI * 2 - Math.PI / 2;
      const radius = compact && index % 2 === 1 ? RADIUS_INNER : RADIUS_OUTER;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      return {
        device,
        index,
        x: CENTER_X + radius * cos,
        y: CENTER_Y + radius * sin,
        cos,
        sin,
        state: visualState(device),
        quarantined: device.simulationState === "QUARANTINED",
      };
    });
  }, [devices, compact]);

  const counts = useMemo(
    () => ({
      normal: nodes.filter((n) => n.state === "normal").length,
      offline: nodes.filter((n) => n.state === "offline").length,
      incident: nodes.filter((n) => n.state === "incident").length,
      quarantined: nodes.filter((n) => n.quarantined).length,
    }),
    [nodes],
  );

  function openDevice(id: string) {
    router.push(`/devices/${id}?from=topology`);
  }

  return (
    <div className="page">
      <style>{STYLES}</style>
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
            <div className={`tp-stage${compact ? " tp-stage--compact" : ""}`}>
              <svg
                viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
                className={`tp-svg${activeId ? " tp-svg--focus" : ""}`}
                role="img"
                aria-label="Device topology graph"
              >
                <defs>
                  <radialGradient id="tp-hub-fill" cx="50%" cy="40%" r="70%">
                    <stop offset="0%" stopColor="#4f8dff" />
                    <stop offset="100%" stopColor="#14306b" />
                  </radialGradient>
                  <filter id="tp-glow" x="-60%" y="-60%" width="220%" height="220%">
                    <feGaussianBlur stdDeviation="6" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>

                {/* backdrop grid */}
                <g aria-hidden="true">
                  {Array.from({ length: Math.floor(WIDTH / 40) + 1 }, (_, i) => (
                    <line key={`gv-${i}`} x1={i * 40} y1={0} x2={i * 40} y2={HEIGHT} className="tp-grid-line" />
                  ))}
                  {Array.from({ length: Math.floor(HEIGHT / 40) + 1 }, (_, i) => (
                    <line key={`gh-${i}`} x1={0} y1={i * 40} x2={WIDTH} y2={i * 40} className="tp-grid-line" />
                  ))}
                  {compact && <circle cx={CENTER_X} cy={CENTER_Y} r={RADIUS_INNER} className="tp-orbit" />}
                  <circle cx={CENTER_X} cy={CENTER_Y} r={RADIUS_OUTER} className="tp-orbit" />
                  <circle cx={CENTER_X} cy={CENTER_Y} r={RADIUS_OUTER + 60} className="tp-orbit tp-orbit--outer" />
                </g>

                {/* links */}
                {nodes.map(({ device, x, y, state, quarantined }) => {
                  const active = activeId === device.id ? " is-active" : "";
                  return (
                    <g key={`link-${device.id}`} aria-hidden="true">
                      <line
                        x1={CENTER_X} y1={CENTER_Y} x2={x} y2={y}
                        className={`tp-link tp-link--${state}${quarantined ? " tp-link--quarantined" : ""}${active}`}
                      />
                      {state !== "offline" && !quarantined && (
                        <line
                          x1={CENTER_X} y1={CENTER_Y} x2={x} y2={y}
                          className={`tp-flow tp-flow--${state}${active}`}
                          style={{ animationDelay: `${-((device.id.length * 7 + nodes.length) % 19) * 0.1}s` }}
                        />
                      )}
                    </g>
                  );
                })}

                {/* hub */}
                <g aria-hidden="true">
                  <circle cx={CENTER_X} cy={CENTER_Y} r={42} className="tp-hub-pulse" />
                  <circle cx={CENTER_X} cy={CENTER_Y} r={42} className="tp-hub-pulse tp-hub-pulse--2" />
                  <circle cx={CENTER_X} cy={CENTER_Y} r={54} className="tp-hub-ring" />
                  <circle cx={CENTER_X} cy={CENTER_Y} r={42} fill="url(#tp-hub-fill)" stroke="#8db6ff" strokeWidth={1.5} filter="url(#tp-glow)" />
                  <text x={CENTER_X} y={CENTER_Y - 2} textAnchor="middle" className="tp-hub-title">INGEST</text>
                  <text x={CENTER_X} y={CENTER_Y + 13} textAnchor="middle" className="tp-hub-sub">iot-ingest-topic</text>
                </g>

                {/* nodes */}
                {nodes.map(({ device, x, y, cos, sin, state, quarantined }) => {
                  const anchor = cos > 0.3 ? "start" : cos < -0.3 ? "end" : "middle";
                  const labelX = anchor === "start" ? x + NODE_R + 10 : anchor === "end" ? x - NODE_R - 10 : x;
                  const sideLabel = anchor !== "middle";
                  const nameY = sideLabel ? y - 1 : sin < 0 ? y - NODE_R - 24 : y + NODE_R + 18;
                  const ipY = nameY + 14;
                  const idSize = device.id.length <= 3 ? 11 : device.id.length <= 5 ? 9 : 7.5;
                  const name = truncate(device.deviceName.split(" · ")[0], 24);

                  return (
                    <g
                      key={device.id}
                      className={`tp-node-g${activeId === device.id ? " is-active" : ""}`}
                      role="link"
                      tabIndex={0}
                      aria-label={`Open ${device.deviceName}`}
                      onClick={() => openDevice(device.id)}
                      onMouseEnter={() => setActiveId(device.id)}
                      onMouseLeave={() => setActiveId(null)}
                      onFocus={() => setActiveId(device.id)}
                      onBlur={() => setActiveId(null)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          openDevice(device.id);
                        }
                      }}
                    >
                      <title>{`${device.deviceName} · ${device.ipAddress} · ${device.status}`}</title>
                      <circle cx={x} cy={y} r={NODE_R + 9} className={`tp-node-halo tp-node-halo--${state}`} />
                      {quarantined && <circle cx={x} cy={y} r={NODE_R + 6} className="tp-node-quarantine" />}
                      <circle cx={x} cy={y} r={NODE_R} className={`tp-node-body tp-node-body--${state}`} />
                      <circle cx={x} cy={y} r={NODE_R + 10} className="tp-focus" />
                      <text x={x} y={y + idSize / 3} textAnchor="middle" className="tp-node-id" style={{ fontSize: idSize }}>
                        {device.id}
                      </text>
                      <g className="tp-label">
                        <text x={labelX} y={nameY} textAnchor={anchor} className="tp-label-name">{name}</text>
                        <text x={labelX} y={ipY} textAnchor={anchor} className="tp-label-ip">{device.ipAddress}</text>
                      </g>
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="tp-legend">
              <span className="tp-legend-item"><i className="tp-dot tp-dot--normal" />Normal · online <b>{counts.normal}</b></span>
              <span className="tp-legend-item"><i className="tp-dot tp-dot--offline" />Offline / other status <b>{counts.offline}</b></span>
              <span className="tp-legend-item"><i className="tp-dot tp-dot--incident" />Linked to an incident <b>{counts.incident}</b></span>
              <span className="tp-legend-item"><i className="tp-dot tp-dot--quarantined" />Quarantined · dashed ring <b>{counts.quarantined}</b></span>
            </div>
          </>
        )}
      </Panel>
    </div>
  );
}
