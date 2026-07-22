import React, { useMemo, useState } from "react";
import {
  ShieldCheck, UserPlus, Wallet, GitPullRequest, Megaphone, UserMinus,
  Check, X, CheckCircle2, XCircle, Inbox,
} from "lucide-react";
import { useStore, agentName, companyApprovals } from "../lib/store";
import { fmtMoney, relTime } from "../lib/format";
import { Panel, Badge, Empty } from "../components/primitives";
import type { Approval, ApprovalType } from "../lib/types";
import "./approvals.css";

const TYPE_META: Record<ApprovalType, { label: string; icon: React.ReactNode; tone: string }> = {
  hire: { label: "Hire", icon: <UserPlus size={14} />, tone: "accent" },
  spend: { label: "Spend", icon: <Wallet size={14} />, tone: "awaiting" },
  override: { label: "Override", icon: <GitPullRequest size={14} />, tone: "blocked" },
  publish: { label: "Publish", icon: <Megaphone size={14} />, tone: "paused" },
  terminate: { label: "Terminate", icon: <UserMinus size={14} />, tone: "offline" },
};

function TypeBadge({ type }: { type: ApprovalType }) {
  const m = TYPE_META[type];
  return (
    <span className={`badge ${m.tone}`}>
      {m.icon}
      {m.label}
    </span>
  );
}

function DecisionHistory({ items }: { items: Approval[] }) {
  const { state } = useStore();
  if (items.length === 0) return null;
  return (
    <Panel title="Decision history" flush>
      <table className="table">
        <thead>
          <tr>
            <th>Request</th>
            <th>Type</th>
            <th>Amount</th>
            <th>Decision</th>
            <th>By</th>
            <th>When</th>
          </tr>
        </thead>
        <tbody>
          {items.map((a) => (
            <tr key={a.id}>
              <td style={{ maxWidth: 320 }}><span className="ellip" style={{ display: "block" }}>{a.title}</span></td>
              <td><TypeBadge type={a.type} /></td>
              <td className="mono">{a.amount ? fmtMoney(a.amount) : "-"}</td>
              <td>
                {a.status === "approved" ? (
                  <Badge tone="working" dot>Approved</Badge>
                ) : (
                  <Badge tone="blocked" dot>Rejected</Badge>
                )}
              </td>
              <td className="muted tiny">{a.decidedBy ?? agentName(state, a.requestedBy)}</td>
              <td className="mono tiny muted">{a.decidedAt ? relTime(a.decidedAt) : "-"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

export function ApprovalsView() {
  const { state, dispatch } = useStore();
  const all = useMemo(
    () => companyApprovals(state, state.activeCompanyId),
    [state, state.activeCompanyId],
  );
  const pending = useMemo(
    () => all.filter((a) => a.status === "pending").sort((x, y) => y.createdAt - x.createdAt),
    [all],
  );
  const decided = useMemo(
    () => all.filter((a) => a.status !== "pending").sort((x, y) => (y.decidedAt ?? 0) - (x.decidedAt ?? 0)),
    [all],
  );
  const [selId, setSelId] = useState<string | undefined>(pending[0]?.id);
  const sel = pending.find((a) => a.id === selId) ?? pending[0];

  const failing = sel ? sel.checks.filter((c) => !c.passed).length : 0;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Approvals</h1>
          <div className="sub">
            Governance inbox - the company proposes, you dispose.{" "}
            <span className="mono">{pending.length}</span> pending.
          </div>
        </div>
        <div className="spacer" />
        <Badge tone={failing > 0 ? "awaiting" : "working"} dot>
          {failing > 0 ? `${failing} policy check${failing > 1 ? "s" : ""} failing` : "Policy engine clear"}
        </Badge>
      </div>

      <div className="ap-grid">
        <div className="ap-list">
          {pending.length === 0 && (
            <Panel flush>
              <Empty
                icon={<Inbox size={22} />}
                title="Inbox zero"
                hint="When agents request hires, spend, or overrides, they land here."
              />
            </Panel>
          )}
          {pending.map((a) => (
            <button
              key={a.id}
              className={`ap-item${sel?.id === a.id ? " sel" : ""}`}
              onClick={() => setSelId(a.id)}
            >
              <div className="row">
                <TypeBadge type={a.type} />
                {a.amount !== undefined && (
                  <span className="mono tiny" style={{ marginLeft: "auto" }}>{fmtMoney(a.amount)}</span>
                )}
              </div>
              <div className="ap-title">{a.title}</div>
              <div className="row tiny muted">
                <span>{agentName(state, a.requestedBy)}</span>
                <span style={{ color: "var(--tx-3)" }}>/</span>
                <span className="mono">{relTime(a.createdAt)}</span>
                {a.checks.some((c) => !c.passed) && (
                  <span className="badge awaiting" style={{ marginLeft: "auto" }}>
                    <i className="dot" />
                    policy flag
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>

        {sel && (
          <div className="ap-detail panel">
            <header className="ap-detail-head">
              <div className="row">
                <TypeBadge type={sel.type} />
                <span className="mono tiny muted">{relTime(sel.createdAt)}</span>
              </div>
              <h2>{sel.title}</h2>
              <div className="tiny muted">
                Requested by <b style={{ color: "var(--tx-1)" }}>{agentName(state, sel.requestedBy)}</b>
                {sel.amount !== undefined && (
                  <> - <span className="mono">{fmtMoney(sel.amount)}/mo</span></>
                )}
              </div>
            </header>

            <section className="ap-section">
              <h4>Rationale</h4>
              <p className="ap-rationale">{sel.rationale}</p>
            </section>

            {sel.taskId && state.tasks[sel.taskId] && (
              <section className="ap-section">
                <h4>Blocked run</h4>
                <div className="tiny muted">
                  Approving lets{" "}
                  <b style={{ color: "var(--tx-1)" }}>{agentName(state, sel.agentId ?? sel.requestedBy)}</b>{" "}
                  execute{" "}
                  <span className="mono">{state.tasks[sel.taskId].code}</span>
                  {" - "}
                  {state.tasks[sel.taskId].title}
                </div>
              </section>
            )}

            {sel.diff && sel.diff.length > 0 && (
              <section className="ap-section">
                <h4>Proposed change</h4>
                {sel.diff.map((d) => (
                  <div className="ap-diff" key={d.label}>
                    <div className="mono tiny muted">{d.label}</div>
                    <div className="ap-diff-row">
                      <span className="ap-before mono tiny">{d.before}</span>
                      <span className="muted">-&gt;</span>
                      <span className="ap-after mono tiny">{d.after}</span>
                    </div>
                  </div>
                ))}
              </section>
            )}

            <section className="ap-section">
              <h4>Policy checks</h4>
              <div className="ap-checks">
                {sel.checks.map((c) => (
                  <div key={c.name} className={`ap-check${c.passed ? " pass" : " fail"}`}>
                    {c.passed ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                    <div className="grow">
                      <div className="tiny" style={{ fontWeight: 600 }}>{c.name}</div>
                      <div className="tiny muted">{c.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <footer className="ap-actions">
              <button
                className="btn danger"
                onClick={() => dispatch({ type: "decideApproval", id: sel.id, approve: false })}
              >
                <X size={14} /> Reject
              </button>
              <span className="grow" />
              <button
                className="btn primary"
                onClick={() => dispatch({ type: "decideApproval", id: sel.id, approve: true })}
              >
                <Check size={14} />
                {sel.type === "hire" ? "Approve hire" : sel.type === "spend" ? "Approve spend" : "Approve"}
              </button>
            </footer>
          </div>
        )}
      </div>

      <div style={{ marginTop: "var(--sp-5)" }}>
        <DecisionHistory items={decided} />
      </div>
    </div>
  );
}
