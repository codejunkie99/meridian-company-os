import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  LayoutDashboard, Network, Target, KanbanSquare, Bot, ShieldCheck,
  Wallet, ScrollText, FileText, Building2, Play, Pause,
  MessagesSquare, Blocks,
} from "lucide-react";
import { useStore } from "../lib/store";
import type { ViewId } from "../lib/types";

interface Item {
  id: string;
  label: string;
  meta?: string;
  icon: React.ReactNode;
  run: () => void;
}

export function CommandPalette() {
  const { state, dispatch } = useStore();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const nav = (view: ViewId) => () => {
    dispatch({ type: "navigate", view });
    dispatch({ type: "palette", open: false });
  };
  const close = () => dispatch({ type: "palette", open: false });

  const items: Item[] = useMemo(() => {
    const base: Item[] = [
      { id: "v-command", label: "Go to Command", meta: "view", icon: <LayoutDashboard size={15} />, run: nav("command") },
      { id: "v-space", label: "Go to Kimi Space", meta: "view", icon: <MessagesSquare size={15} />, run: nav("space") },
      { id: "v-org", label: "Go to Org Chart", meta: "view", icon: <Network size={15} />, run: nav("org") },
      { id: "v-goals", label: "Go to Goals", meta: "view", icon: <Target size={15} />, run: nav("goals") },
      { id: "v-work", label: "Go to Work", meta: "view", icon: <KanbanSquare size={15} />, run: nav("work") },
      { id: "v-agents", label: "Go to Agents", meta: "view", icon: <Bot size={15} />, run: nav("agents") },
      { id: "v-skills", label: "Go to Skills", meta: "view", icon: <Blocks size={15} />, run: nav("skills") },
      { id: "v-approvals", label: "Go to Approvals", meta: "view", icon: <ShieldCheck size={15} />, run: nav("approvals") },
      { id: "v-finance", label: "Go to Finance", meta: "view", icon: <Wallet size={15} />, run: nav("finance") },
      { id: "v-activity", label: "Go to Activity", meta: "view", icon: <ScrollText size={15} />, run: nav("activity") },
      { id: "v-reports", label: "Go to Reports", meta: "view", icon: <FileText size={15} />, run: nav("reports") },
      { id: "v-portfolio", label: "Go to Portfolio", meta: "view", icon: <Building2 size={15} />, run: nav("portfolio") },
      {
        id: "sim",
        label: state.simRunning ? "Pause simulation" : "Resume simulation",
        meta: "action",
        icon: state.simRunning ? <Pause size={15} /> : <Play size={15} />,
        run: () => { dispatch({ type: "toggleSim" }); close(); },
      },
    ];
    // Agents and tasks become searchable destinations.
    for (const a of Object.values(state.agents)) {
      if (a.companyId !== state.activeCompanyId) continue;
      base.push({
        id: `a-${a.id}`,
        label: a.name,
        meta: a.title,
        icon: <Bot size={15} />,
        run: () => {
          dispatch({ type: "navigate", view: "agents" });
          dispatch({ type: "selectAgent", id: a.id });
          close();
        },
      });
    }
    for (const t of Object.values(state.tasks)) {
      if (t.companyId !== state.activeCompanyId) continue;
      base.push({
        id: `t-${t.id}`,
        label: t.title,
        meta: t.code,
        icon: <KanbanSquare size={15} />,
        run: () => {
          dispatch({ type: "navigate", view: "work" });
          dispatch({ type: "selectTask", id: t.id });
          close();
        },
      });
    }
    return base;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.agents, state.tasks, state.activeCompanyId, state.simRunning]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return items.slice(0, 12);
    return items
      .filter((i) => `${i.label} ${i.meta ?? ""}`.toLowerCase().includes(needle))
      .slice(0, 12);
  }, [items, q]);

  useEffect(() => {
    if (state.paletteOpen) {
      setQ("");
      setSel(0);
      window.setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [state.paletteOpen]);

  useEffect(() => setSel(0), [q]);

  if (!state.paletteOpen) return null;

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, filtered.length - 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
    if (e.key === "Enter" && filtered[sel]) { e.preventDefault(); filtered[sel].run(); }
  };

  return (
    <div className="palette-scrim" onMouseDown={close}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={onKey}
          placeholder="Jump to a view, agent, or task..."
        />
        <div className="p-list">
          {filtered.map((item, i) => (
            <div
              key={item.id}
              className={`p-item${i === sel ? " sel" : ""}`}
              onMouseEnter={() => setSel(i)}
              onClick={item.run}
            >
              {item.icon}
              <span className="ellip">{item.label}</span>
              {item.meta && <span className="p-meta ellip">{item.meta}</span>}
            </div>
          ))}
          {filtered.length === 0 && (
            <div className="p-item" style={{ cursor: "default" }}>No matches.</div>
          )}
        </div>
      </div>
    </div>
  );
}
