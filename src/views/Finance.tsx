import React, { useMemo, useState } from "react";
import { TrendingUp, AlertTriangle, ArrowUpRight, ArrowDownRight } from "lucide-react";
import { useStore, companyAgents, useCompany } from "../lib/store";
import { fmtMoney, fmtMoneyExact, fmtNum, fmtPct, fmtClock, fmtDate } from "../lib/format";
import { Panel, Progress, Sparkline, Avatar, Badge, StatusBadge } from "../components/primitives";
import "./finance.css";

type Range = 7 | 14 | 21;

export function FinanceView() {
  const { state } = useStore();
  const company = useCompany();
  const [range, setRange] = useState<Range>(14);
  const agents = useMemo(
    () => companyAgents(state, state.activeCompanyId),
    [state, state.activeCompanyId],
  );
  const daily = useMemo(() => {
    const days: { label: string; total: number }[] = [];
    const now = Date.now();
    for (let i = range - 1; i >= 0; i--) {
      const dayStart = new Date(now - i * 86_400_000);
      dayStart.setHours(0, 0, 0, 0);
      const dayEnd = dayStart.getTime() + 86_400_000;
      const total = company.ledger
        .filter((e) => e.ts >= dayStart.getTime() && e.ts < dayEnd)
        .reduce((s, e) => s + e.cost, 0);
      days.push({ label: fmtDate(dayStart.getTime()), total });
    }
    return days;
  }, [company.ledger, range]);
  const monthSpend = company.budgets.reduce((s, b) => s + b.spent, 0);
  const monthLimit = company.monthlyBurnLimit;
  const dayOfMonth = new Date().getDate();
  const projected = (monthSpend / dayOfMonth) * 30;
  const overProjection = projected > monthLimit;
  const monthStart = useMemo(() => {
    const start = new Date(state.clock);
    start.setDate(1);
    start.setHours(0, 0, 0, 0);
    return start.getTime();
  }, [state.clock]);
  const realMonth = useMemo(
    () =>
      Object.values(state.runs).reduce(
        (acc, run) => {
          const ts = run.finishedAt ?? run.startedAt;
          if (run.companyId !== company.id || ts < monthStart) return acc;
          return {
            count: acc.count + 1,
            spend: acc.spend + (run.costUsd ?? 0),
          };
        },
        { count: 0, spend: 0 },
      ),
    [state.runs, company.id, monthStart],
  );
  const deptRows = useMemo(
    () =>
      company.budgets.map((b) => {
        const proj = (b.spent / dayOfMonth) * 30;
        return { ...b, proj, pct: b.spent / b.limit, over: proj > b.limit };
      }),
    [company.budgets, dayOfMonth],
  );
  const agentRows = useMemo(
    () =>
      agents
        .filter((a) => a.monthlyBudget > 0)
        .map((a) => ({ ...a, pct: a.spent / a.monthlyBudget, proj: (a.spent / dayOfMonth) * 30 }))
        .sort((x, y) => y.pct - x.pct),
    [agents, dayOfMonth],
  );
  const alerts = useMemo(() => {
    const out: { icon: React.ReactNode; text: string; tone: "warn" | "err" }[] = [];
    for (const a of agentRows) {
      if (a.pct >= 1)
        out.push({ icon: <AlertTriangle size={14} />, text: `${a.name} is out of budget (${fmtPct(a.pct)} of ${fmtMoney(a.monthlyBudget)}). Heartbeats throttle to zero at 100%.`, tone: "err" });
      else if (a.pct >= 0.9)
        out.push({ icon: <AlertTriangle size={14} />, text: `${a.name} at ${fmtPct(a.pct)} of monthly budget.`, tone: "warn" });
    }
    for (const d of deptRows) {
      if (d.over)
        out.push({ icon: <TrendingUp size={14} />, text: `${d.department} projected ${fmtMoney(d.proj)} vs ${fmtMoney(d.limit)} envelope (+${fmtPct(d.proj / d.limit - 1)}).`, tone: "warn" });
    }
    if (overProjection)
      out.push({ icon: <TrendingUp size={14} />, text: `Company projected ${fmtMoney(projected)} vs ${fmtMoney(monthLimit)} monthly limit.`, tone: "err" });
    return out;
  }, [agentRows, deptRows, overProjection, projected, monthLimit]);
  const recent = useMemo(() => [...company.ledger].slice(-14).reverse(), [company.ledger]);
  const maxDaily = Math.max(...daily.map((d) => d.total), 1);
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Finance</h1>
          <div className="sub">Burn, budgets, and the ledger - every token accounted for.</div>
        </div>
        <div className="spacer" />
        <div className="seg">
          {([7, 14, 21] as Range[]).map((r) => (
            <button key={r} className={range === r ? "on" : ""} onClick={() => setRange(r)}>
              {r}d
            </button>
          ))}
        </div>
      </div>
      <div className="fin-kpis panel">
        <div className="stat">
          <span className="label">Spent this month</span>
          <span className="value">{fmtMoney(monthSpend)}</span>
          <span className="delta muted">of {fmtMoney(monthLimit)} limit</span>
        </div>
        <div className="stat">
          <span className="label">Projected month-end</span>
          <span className="value" style={{ color: overProjection ? "var(--st-blocked)" : undefined }}>
            {fmtMoney(projected)}
          </span>
          <span className={`delta ${overProjection ? "down" : "up"}`}>
            {overProjection ? <ArrowUpRight size={11} /> : <ArrowDownRight size={11} />}
            {overProjection ? `${fmtPct(projected / monthLimit - 1)} over` : "within limit"}
          </span>
        </div>
        <div className="stat">
          <span className="label">Real spend this month</span>
          <span className="value">{fmtMoneyExact(realMonth.spend)}</span>
          <span className="delta muted"><span className="mono">{fmtNum(realMonth.count)}</span> runs captured</span>
        </div>
        <div className="stat">
          <span className="label">Avg daily burn ({range}d)</span>
          <span className="value">{fmtMoney(daily.reduce((s, d) => s + d.total, 0) / range)}</span>
          <span className="delta muted">{fmtNum(company.ledger.reduce((s, e) => s + e.tokens, 0))} tokens total</span>
        </div>
        <div className="fin-spark">
          <Sparkline data={daily.map((d) => d.total)} width={180} height={40} stroke={overProjection ? "var(--st-blocked)" : "var(--accent)"} />
        </div>
      </div>
      <div className="fin-grid">
        <Panel title="Daily burn" right={<span className="tiny muted mono">{range} days</span>}>
          <div className="fin-bars">
            {daily.map((d) => (
              <div key={d.label} className="fin-bar" title={`${d.label}: ${fmtMoneyExact(d.total)}`}>
                <i style={{ height: `${Math.max(2, (d.total / maxDaily) * 100)}%` }} />
                <span className="mono">{d.label.split(" ")[1]}</span>
              </div>
            ))}
          </div>
        </Panel>
        <Panel title="Alerts" flush>
          {alerts.length === 0 ? (
            <div className="empty"><div>All clear</div><div className="hint">No budget risks detected.</div></div>
          ) : (
            <div className="fin-alerts">
              {alerts.map((a, i) => (
                <div key={i} className={`fin-alert ${a.tone}`}>
                  {a.icon}
                  <span className="tiny">{a.text}</span>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
      <div className="fin-grid" style={{ marginTop: "var(--sp-4)" }}>
        <Panel title="Department envelopes" flush>
          <table className="table">
            <thead>
              <tr><th>Department</th><th>Spent</th><th>Envelope</th><th style={{ width: "34%" }}>Usage</th><th>Projected</th></tr>
            </thead>
            <tbody>
              {deptRows.map((d) => (
                <tr key={d.department}>
                  <td style={{ fontWeight: 550 }}>{d.department}</td>
                  <td className="mono">{fmtMoney(d.spent)}</td>
                  <td className="mono muted">{fmtMoney(d.limit)}</td>
                  <td>
                    <div className="row">
                      <span className="grow"><Progress value={d.pct} /></span>
                      <span className="mono tiny muted">{fmtPct(d.pct)}</span>
                    </div>
                  </td>
                  <td>
                    <span className="mono tiny" style={{ color: d.over ? "var(--st-blocked)" : "var(--tx-2)" }}>
                      {fmtMoney(d.proj)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <Panel title="Agent budgets" flush>
          <table className="table">
            <thead>
              <tr><th>Agent</th><th>Status</th><th style={{ width: "30%" }}>Budget</th><th>Projected</th></tr>
            </thead>
            <tbody>
              {agentRows.map((a) => (
                <tr key={a.id}>
                  <td>
                    <div className="row">
                      <Avatar agent={a} size="sm" />
                      <div>
                        <div style={{ fontWeight: 550 }}>{a.name}</div>
                        <div className="tiny muted">{a.title}</div>
                      </div>
                    </div>
                  </td>
                  <td><StatusBadge status={a.status} /></td>
                  <td>
                    <div className="row">
                      <span className="grow"><Progress value={a.pct} /></span>
                      <span className="mono tiny muted">{fmtMoney(a.spent)}/{fmtMoney(a.monthlyBudget)}</span>
                    </div>
                  </td>
                  <td>
                    {a.proj > a.monthlyBudget ? (
                      <Badge tone="blocked" dot>{fmtMoney(a.proj)}</Badge>
                    ) : (
                      <span className="mono tiny muted">{fmtMoney(a.proj)}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>
      <div style={{ marginTop: "var(--sp-4)" }}>
        <Panel title="Ledger" right={<span className="tiny muted mono">last {recent.length} entries</span>} flush>
          <table className="table">
            <thead>
              <tr><th>Time</th><th>Agent</th><th>Source</th><th>Model</th><th>Tokens</th><th style={{ textAlign: "right" }}>Cost</th></tr>
            </thead>
            <tbody>
              {recent.map((e) => (
                <tr key={e.id}>
                  <td className="mono tiny muted">{fmtClock(e.ts)}</td>
                  <td>{state.agents[e.agentId]?.name ?? e.agentId}</td>
                  <td>
                    <Badge tone={e.taskCode ? "accent" : "idle"}>{e.taskCode ?? "seed"}</Badge>
                  </td>
                  <td className="mono tiny muted">{e.model}</td>
                  <td className="mono tiny">{fmtNum(e.tokens)}</td>
                  <td className="mono tiny" style={{ textAlign: "right" }}>{fmtMoneyExact(e.cost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>
    </div>
  );
}
