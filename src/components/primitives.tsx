// Shared primitives. One component per job; variants are props.

import React from "react";
import type { Agent, AgentStatus } from "../lib/types";

// ---- Avatar ---------------------------------------------------------------

export function Avatar({
  agent,
  size,
  presence = true,
}: {
  agent: Pick<Agent, "name" | "color" | "status" | "kind">;
  size?: "sm" | "lg";
  presence?: boolean;
}) {
  const initials = agent.name
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("");
  const hue = `var(--av-${agent.color}, var(--av-stone))`;
  return (
    <span
      className={`avatar${size ? ` ${size}` : ""}`}
      style={{
        background: `color-mix(in srgb, ${hue} 22%, var(--bg-2))`,
        color: hue,
        border: `1px solid color-mix(in srgb, ${hue} 40%, transparent)`,
      }}
      title={agent.name}
    >
      {agent.kind === "ai" ? initials : initials}
      {presence && <i className={`presence ${agent.status}`} />}
    </span>
  );
}

// ---- Status badge ----------------------------------------------------------

const STATUS_LABEL: Record<AgentStatus, string> = {
  working: "Working",
  idle: "Idle",
  paused: "Paused",
  blocked: "Blocked",
  offline: "Offline",
};

export function StatusBadge({ status }: { status: AgentStatus }) {
  return (
    <span className={`badge ${status}`}>
      <i className={`dot ${status === "working" ? "pulse" : ""}`} />
      {STATUS_LABEL[status]}
    </span>
  );
}

export function Badge({
  tone,
  children,
  dot,
}: {
  tone?: string;
  children: React.ReactNode;
  dot?: boolean;
}) {
  return (
    <span className={`badge ${tone ?? ""}`}>
      {dot && <i className="dot" />}
      {children}
    </span>
  );
}

// ---- Progress ---------------------------------------------------------------

export function Progress({
  value,
  tone,
}: {
  value: number; // 0..1 (can exceed 1 for budgets)
  tone?: "warn" | "over";
}) {
  const cls = tone ?? (value > 1 ? "over" : value > 0.85 ? "warn" : "");
  return (
    <span className={`progress ${cls}`}>
      <i style={{ width: `${Math.min(1, value) * 100}%` }} />
    </span>
  );
}

// ---- Sparkline (hand-rolled SVG) --------------------------------------------

export function Sparkline({
  data,
  width = 96,
  height = 26,
  stroke = "var(--accent)",
  fill = true,
}: {
  data: number[];
  width?: number;
  height?: number;
  stroke?: string;
  fill?: boolean;
}) {
  if (data.length < 2) return null;
  const max = Math.max(...data);
  const min = Math.min(...data);
  const span = max - min || 1;
  const stepX = width / (data.length - 1);
  const pts = data.map((v, i) => [i * stepX, height - 3 - ((v - min) / span) * (height - 6)] as const);
  const line = pts.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${width},${height} L0,${height} Z`;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden>
      {fill && <path d={area} fill={stroke} opacity={0.12} />}
      <path d={line} fill="none" stroke={stroke} strokeWidth={1.5} strokeLinejoin="round" />
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r={2.2} fill={stroke} />
    </svg>
  );
}

// ---- Panel ------------------------------------------------------------------

export function Panel({
  title,
  right,
  children,
  flush,
  style,
}: {
  title?: React.ReactNode;
  right?: React.ReactNode;
  children: React.ReactNode;
  flush?: boolean;
  style?: React.CSSProperties;
}) {
  return (
    <section className="panel" style={style}>
      {title !== undefined && (
        <header className="panel-head">
          <h3>{title}</h3>
          <span className="spacer" />
          {right}
        </header>
      )}
      <div className={`panel-body${flush ? " flush" : ""}`}>{children}</div>
    </section>
  );
}

// ---- Empty state ---------------------------------------------------------------

export function Empty({
  icon,
  title,
  hint,
}: {
  icon: React.ReactNode;
  title: string;
  hint: string;
}) {
  return (
    <div className="empty">
      <span className="glyph">{icon}</span>
      <div>{title}</div>
      <div className="hint">{hint}</div>
    </div>
  );
}

// ---- Key-value line -------------------------------------------------------------

export function KV({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="row" style={{ justifyContent: "space-between", padding: "3px 0" }}>
      <span className="muted tiny">{k}</span>
      <span className="tiny" style={{ fontWeight: 550 }}>{v}</span>
    </div>
  );
}
