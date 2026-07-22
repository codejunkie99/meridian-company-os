import React, { type FormEvent, useEffect, useMemo, useState } from "react";
import { Building2, ArrowRight, Users, Bot, Wallet, TrendingUp, TrendingDown, Plus, X } from "lucide-react";
import { useStore, companyAgents } from "../lib/store";
import { fmtMoney, fmtPct } from "../lib/format";
import { executeFoundingRun } from "../lib/runtime";
import { uid } from "../lib/format";
import { Progress, Badge, Sparkline } from "../components/primitives";
import "./portfolio.css";

const STAGES = ["Pre-seed", "Seed", "Series A", "Series B", "Growth"] as const;

export function PortfolioView() {
  const { state, dispatch } = useStore();
  const [creatingCompany, setCreatingCompany] = useState(false);
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState("");
  const [mission, setMission] = useState("");
  const [stage, setStage] = useState<(typeof STAGES)[number]>("Pre-seed");
  const [monthlyBurnLimit, setMonthlyBurnLimit] = useState("5000");
  const [northStarLabel, setNorthStarLabel] = useState("Weekly active users");

  const rows = useMemo(
    () =>
      Object.values(state.companies).map((c) => {
        const agents = companyAgents(state, c.id);
        const ai = agents.filter((a) => a.kind === "ai");
        const spent = c.budgets.reduce((s, b) => s + b.spent, 0);
        const limit = c.monthlyBurnLimit;
        const pending = Object.values(state.approvals).filter(
          (a) => a.companyId === c.id && a.status === "pending",
        ).length;
        const working = agents.filter((a) => a.status === "working").length;
        // 14-day burn sparkline from ledger where available.
        const now = Date.now();
        const series: number[] = [];
        for (let i = 13; i >= 0; i--) {
          const start = new Date(now - i * 86_400_000);
          start.setHours(0, 0, 0, 0);
          const end = start.getTime() + 86_400_000;
          series.push(c.ledger.filter((e) => e.ts >= start.getTime() && e.ts < end).reduce((s, e) => s + e.cost, 0));
        }
        return { c, agents, ai, spent, limit, pending, working, series };
      }),
    [state],
  );

  const totals = useMemo(
    () => ({
      companies: rows.length,
      agents: rows.reduce((s, r) => s + r.agents.length, 0),
      spent: rows.reduce((s, r) => s + r.spent, 0),
      limit: rows.reduce((s, r) => s + r.limit, 0),
      pending: rows.reduce((s, r) => s + r.pending, 0),
    }),
    [rows],
  );

  const closeCompanyModal = () => {
    setCreatingCompany(false);
    setName("");
    setIndustry("");
    setMission("");
    setStage("Pre-seed");
    setMonthlyBurnLimit("5000");
    setNorthStarLabel("Weekly active users");
  };

  const submitCompany = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) return;
    const burnLimit = Number(monthlyBurnLimit);
    const companyId = uid("co");
    const cosId = uid("agent");
    const foundingTaskId = uid("task");
    const burn = Number.isFinite(burnLimit) && burnLimit > 0 ? Math.round(burnLimit) : 5_000;
    dispatch({
      type: "createCompany",
      id: companyId,
      cosId,
      foundingTaskId,
      name: trimmedName,
      industry: industry.trim(),
      mission: mission.trim(),
      stage,
      monthlyBurnLimit: burn,
      northStarLabel: northStarLabel.trim() || "Weekly active users",
    });
    // Agent-first founding: the Chief of Staff drafts the operating plan
    // from the mission in a real local run, then it lands in one dispatch.
    void executeFoundingRun(
      dispatch,
      {
        id: companyId,
        name: trimmedName,
        industry: industry.trim(),
        mission: mission.trim(),
        stage,
        northStar: { label: northStarLabel.trim() || "Weekly active users", value: "0", delta: "+0%", up: true },
        monthlyBurnLimit: burn,
        budgets: [],
        ledger: [],
      },
      cosId,
      foundingTaskId,
    );
    closeCompanyModal();
  };

  useEffect(() => {
    if (!creatingCompany) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeCompanyModal();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [creatingCompany]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Portfolio</h1>
          <div className="sub">One control plane, every company. Complete data isolation per tenant.</div>
        </div>
        <div className="spacer" />
        <button className="btn primary" onClick={() => setCreatingCompany(true)} type="button">
          <Plus size={14} /> New company
        </button>
        <div className="pf-totals">
          <span className="stat">
            <span className="label">Companies</span>
            <span className="value">{totals.companies}</span>
          </span>
          <span className="stat">
            <span className="label">Total agents</span>
            <span className="value">{totals.agents}</span>
          </span>
          <span className="stat">
            <span className="label">Combined burn</span>
            <span className="value">{fmtMoney(totals.spent)}</span>
            <span className="delta muted">of {fmtMoney(totals.limit)}</span>
          </span>
          <span className="stat">
            <span className="label">Awaiting you</span>
            <span className="value" style={{ color: totals.pending > 0 ? "var(--st-awaiting)" : undefined }}>
              {totals.pending}
            </span>
          </span>
        </div>
      </div>

      <div className="pf-grid">
        {rows.map(({ c, agents, ai, spent, limit, pending, working, series }) => {
          const isActive = c.id === state.activeCompanyId;
          return (
            <section key={c.id} className={`pf-card panel${isActive ? " active" : ""}`}>
              <header className="pf-card-head">
                <span className="pf-glyph"><Building2 size={16} /></span>
                <div className="grow">
                  <div className="row">
                    <h3>{c.name}</h3>
                    {isActive && <Badge tone="accent" dot>Active</Badge>}
                  </div>
                  <div className="tiny muted">{c.industry} - {c.stage}</div>
                </div>
                {series.some((v) => v > 0) ? (
                  <Sparkline data={series} width={110} height={30} />
                ) : (
                  <span className="tiny muted">no ledger data</span>
                )}
              </header>

              <p className="pf-mission">{c.mission}</p>

              <div className="row tiny muted" style={{ gap: 4 }}>
                {c.northStar.up ? <TrendingUp size={13} color="var(--st-working)" /> : <TrendingDown size={13} color="var(--st-blocked)" />}
                <span>{c.northStar.label}</span>
                <b className="mono" style={{ color: "var(--tx-0)" }}>{c.northStar.value}</b>
                <span className="mono" style={{ color: c.northStar.up ? "var(--st-working)" : "var(--st-blocked)" }}>{c.northStar.delta}</span>
              </div>

              <div className="pf-metrics">
                <div className="pf-metric">
                  <span className="pf-ico"><Users size={13} /></span>
                  <span className="mono">{agents.length}</span>
                  <span className="tiny muted">people</span>
                </div>
                <div className="pf-metric">
                  <span className="pf-ico"><Bot size={13} /></span>
                  <span className="mono">{ai.length}</span>
                  <span className="tiny muted">agents</span>
                </div>
                <div className="pf-metric">
                  <span className="pf-ico"><Wallet size={13} /></span>
                  <span className="mono">{fmtMoney(spent)}</span>
                  <span className="tiny muted">of {fmtMoney(limit)}</span>
                </div>
              </div>

              <div className="row">
                <span className="grow"><Progress value={spent / limit} /></span>
                <span className="mono tiny muted">{fmtPct(spent / limit)}</span>
              </div>

              <footer className="pf-foot">
                <span className="tiny muted">
                  <b className="mono" style={{ color: "var(--tx-1)" }}>{working}</b> working now
                  {pending > 0 && (
                    <> - <span style={{ color: "var(--st-awaiting)" }}>{pending} approval{pending > 1 ? "s" : ""} pending</span></>
                  )}
                </span>
                <span className="grow" />
                {isActive ? (
                  <span className="tiny muted">Currently managing</span>
                ) : (
                  <button
                    className="btn sm"
                    onClick={() => dispatch({ type: "setCompany", id: c.id })}
                  >
                    Switch to {c.name} <ArrowRight size={12} />
                  </button>
                )}
              </footer>
            </section>
          );
        })}
      </div>
      {creatingCompany && (
        <div className="pf-modal-scrim" onMouseDown={closeCompanyModal}>
          <form className="pf-modal" onMouseDown={(event) => event.stopPropagation()} onSubmit={submitCompany}>
            <header className="pf-modal-head">
              <div>
                <h2>New company</h2>
                <p>Create a tenant with a founder agent and isolated operating data.</p>
              </div>
              <button aria-label="Close new company modal" className="btn ghost sm pf-close" onClick={closeCompanyModal} type="button">
                <X size={14} />
              </button>
            </header>

            <div className="pf-form">
              <label className="pf-field">
                <span>Name</span>
                <input
                  autoFocus
                  className="pf-input"
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Meridian Labs"
                  required
                  type="text"
                  value={name}
                />
              </label>

              <label className="pf-field">
                <span>Industry</span>
                <input
                  className="pf-input"
                  onChange={(event) => setIndustry(event.target.value)}
                  placeholder="AI operations"
                  type="text"
                  value={industry}
                />
              </label>

              <label className="pf-field">
                <span>Mission</span>
                <textarea
                  className="pf-input"
                  onChange={(event) => setMission(event.target.value)}
                  placeholder="What this company exists to accomplish"
                  rows={4}
                  value={mission}
                />
              </label>

              <div className="pf-form-grid">
                <label className="pf-field">
                  <span>Stage</span>
                  <select className="pf-input" onChange={(event) => setStage(event.target.value as (typeof STAGES)[number])} value={stage}>
                    {STAGES.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="pf-field">
                  <span>Monthly burn limit</span>
                  <input
                    className="pf-input mono"
                    min={100}
                    onChange={(event) => setMonthlyBurnLimit(event.target.value)}
                    step={100}
                    type="number"
                    value={monthlyBurnLimit}
                  />
                </label>
              </div>

              <label className="pf-field">
                <span>North-star metric label</span>
                <input
                  className="pf-input"
                  onChange={(event) => setNorthStarLabel(event.target.value)}
                  placeholder="Weekly active users"
                  type="text"
                  value={northStarLabel}
                />
              </label>
            </div>

            <footer className="pf-modal-foot">
              <button className="btn ghost" onClick={closeCompanyModal} type="button">
                Cancel
              </button>
              <button className="btn primary" disabled={!name.trim()} type="submit">
                <Plus size={14} />
                Create company
              </button>
            </footer>
          </form>
        </div>
      )}
    </div>
  );
}
