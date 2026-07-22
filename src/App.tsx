import React from "react";
import {
  LayoutDashboard, Network, Target, KanbanSquare, Bot, ShieldCheck,
  Wallet, ScrollText, FileText, Building2, Search, Play, Pause,
  CheckCircle2, AlertTriangle, XCircle, ChevronsUpDown,
  MessagesSquare, Blocks, LoaderCircle,
} from "lucide-react";
import { useStore } from "./lib/store";
import type { ViewId } from "./lib/types";
import { CommandPalette } from "./components/CommandPalette";

import { CommandView } from "./views/Command";
import { OrgView } from "./views/Org";
import { GoalsView } from "./views/Goals";
import { WorkView } from "./views/Work";
import { AgentsView } from "./views/Agents";
import { ApprovalsView } from "./views/Approvals";
import { FinanceView } from "./views/Finance";
import { ActivityView } from "./views/Activity";
import { ReportsView } from "./views/Reports";
import { PortfolioView } from "./views/Portfolio";
import { SkillsView } from "./views/Skills";
import { SpaceView } from "./views/Space";

const NAV: { group: string; items: { view: ViewId; label: string; icon: React.ReactNode }[] }[] = [
  {
    group: "Operate",
    items: [
      { view: "command", label: "Command", icon: <LayoutDashboard size={15} /> },
      { view: "space", label: "Kimi Space", icon: <MessagesSquare size={15} /> },
      { view: "work", label: "Work", icon: <KanbanSquare size={15} /> },
      { view: "goals", label: "Goals", icon: <Target size={15} /> },
      { view: "org", label: "Org Chart", icon: <Network size={15} /> },
      { view: "agents", label: "Agents", icon: <Bot size={15} /> },
      { view: "skills", label: "Skills", icon: <Blocks size={15} /> },
    ],
  },
  {
    group: "Govern",
    items: [
      { view: "approvals", label: "Approvals", icon: <ShieldCheck size={15} /> },
      { view: "finance", label: "Finance", icon: <Wallet size={15} /> },
      { view: "activity", label: "Activity", icon: <ScrollText size={15} /> },
      { view: "reports", label: "Reports", icon: <FileText size={15} /> },
    ],
  },
  {
    group: "Portfolio",
    items: [{ view: "portfolio", label: "Companies", icon: <Building2 size={15} /> }],
  },
];

const VIEW_TITLE: Record<ViewId, string> = {
  command: "Command",
  space: "Kimi Space",
  org: "Org Chart",
  goals: "Goals",
  work: "Work",
  agents: "Agents",
  skills: "Skills",
  approvals: "Approvals",
  finance: "Finance",
  activity: "Activity",
  reports: "Reports",
  portfolio: "Portfolio",
};

function Toasts() {
  const { state, dispatch } = useStore();
  return (
    <div className="toasts">
      {state.toasts.map((t) => (
        <div key={t.id} className={`toast ${t.tone}`} onClick={() => dispatch({ type: "dismissToast", id: t.id })}>
          <span className="t-ico">
            {t.tone === "ok" ? <CheckCircle2 size={15} /> : t.tone === "warn" ? <AlertTriangle size={15} /> : <XCircle size={15} />}
          </span>
          <span>
            <div className="t-title">{t.title}</div>
            {t.body && <div className="t-body">{t.body}</div>}
          </span>
        </div>
      ))}
    </div>
  );
}

function CompanySwitcher() {
  const { state, dispatch } = useStore();
  const active = state.companies[state.activeCompanyId];
  return (
    <label className="row" style={{ gap: 6 }}>
      <span className="muted tiny">Company</span>
      <span className="row" style={{
        position: "relative",
        border: "1px solid var(--line)", borderRadius: "var(--r-sm)",
        background: "var(--bg-2)", padding: "4px 8px", gap: 6,
      }}>
        <b style={{ fontSize: 13 }}>{active.name}</b>
        <ChevronsUpDown size={13} color="var(--tx-2)" />
        <select
          value={state.activeCompanyId}
          onChange={(e) => dispatch({ type: "setCompany", id: e.target.value })}
          style={{
            position: "absolute", opacity: 0, inset: 0, cursor: "pointer",
          }}
          aria-label="Switch company"
        >
          {Object.values(state.companies).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </span>
    </label>
  );
}

export default function App() {
  const { state, dispatch } = useStore();
  const company = state.companies[state.activeCompanyId];
  const pending = Object.values(state.approvals).filter(
    (a) => a.companyId === state.activeCompanyId && a.status === "pending",
  ).length;
  const working = Object.values(state.agents).filter(
    (a) => a.companyId === state.activeCompanyId && a.status === "working",
  ).length;
  const runningRuns = Object.values(state.runs).filter((run) => run.status === "running").length;

  const counts: Partial<Record<ViewId, { n: number; hot?: boolean }>> = {
    approvals: { n: pending, hot: pending > 0 },
    agents: { n: working },
    work: {
      n: Object.values(state.tasks).filter(
        (t) => t.companyId === state.activeCompanyId && t.status !== "done" && t.status !== "backlog",
      ).length,
    },
  };

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="mark">M</span>
          <span className="name">Meridian <span>OS</span></span>
        </div>
        <nav className="nav">
          {NAV.map((g) => (
            <React.Fragment key={g.group}>
              <div className="nav-group">{g.group}</div>
              {g.items.map((item) => (
                <button
                  key={item.view}
                  className={`nav-item${state.view === item.view ? " active" : ""}`}
                  onClick={() => dispatch({ type: "navigate", view: item.view })}
                >
                  {item.icon}
                  {item.label}
                  {counts[item.view] && (
                    <span className={`count${counts[item.view]!.hot ? " hot" : ""}`}>
                      {counts[item.view]!.n}
                    </span>
                  )}
                </button>
              ))}
            </React.Fragment>
          ))}
        </nav>
        <div className="side-foot">
          <button
            aria-pressed={state.autopilot}
            className="btn ghost sm side-control"
            onClick={() => dispatch({ type: "toggleAutopilot" })}
            type="button"
          >
            <Bot size={13} />
            {state.autopilot ? "Autopilot" : "Autopilot off"}
            <span className="grow" />
            {state.autopilot && <i className="side-dot pulse" />}
          </button>
          {runningRuns > 0 && (
            <button
              className="btn ghost sm side-control side-runs"
              onClick={() => dispatch({ type: "navigate", view: "activity" })}
              type="button"
            >
              <LoaderCircle className="spin" size={13} />
              <span className="mono">{runningRuns}</span> running
            </button>
          )}
          <button
            className="btn ghost sm side-control"
            onClick={() => dispatch({ type: "toggleSim" })}
            type="button"
          >
            {state.simRunning ? <Pause size={13} /> : <Play size={13} />}
            {state.simRunning ? "Live simulation" : "Simulation paused"}
            <span className="grow" />
            {state.simRunning && <i className="side-dot pulse" />}
          </button>
          <button className="btn ghost sm side-control" onClick={() => dispatch({ type: "palette", open: true })} type="button">
            <Search size={13} /> Quick jump <span className="grow" /> <span className="kbd">⌘K</span>
          </button>
        </div>
      </aside>

      <header className="topbar">
        <div className="crumbs">
          <b>{company.name}</b>
          <span style={{ color: "var(--tx-3)" }}>/</span>
          <span>{VIEW_TITLE[state.view]}</span>
        </div>
        <span className="badge accent" title="North star">
          {company.northStar.label}: <b className="mono">{company.northStar.value}</b>
        </span>
        <div className="spacer" />
        <CompanySwitcher />
        <span className="mono tiny muted">{new Date(state.clock).toLocaleTimeString("en-US", { hour12: false })}</span>
      </header>

      <main className="main">
        {state.view === "command" && <CommandView />}
        {state.view === "space" && <SpaceView />}
        {state.view === "org" && <OrgView />}
        {state.view === "goals" && <GoalsView />}
        {state.view === "work" && <WorkView />}
        {state.view === "agents" && <AgentsView />}
        {state.view === "skills" && <SkillsView />}
        {state.view === "approvals" && <ApprovalsView />}
        {state.view === "finance" && <FinanceView />}
        {state.view === "activity" && <ActivityView />}
        {state.view === "reports" && <ReportsView />}
        {state.view === "portfolio" && <PortfolioView />}
      </main>

      <CommandPalette />
      <Toasts />
    </div>
  );
}
