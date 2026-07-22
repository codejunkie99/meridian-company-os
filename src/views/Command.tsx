import { useMemo } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  ExternalLink,
  Gauge,
  ListChecks,
  ShieldCheck,
  Target,
  Users,
  XCircle,
  Zap,
} from "lucide-react";
import { Avatar, Badge, Empty, Panel, Progress, Sparkline, StatusBadge } from "../components/primitives";
import { agentName, companyAgents, companyApprovals, companyGoals as selectCompanyGoals, companyTasks, useStore } from "../lib/store";
import type { ActivityEvent, Agent, Approval, BudgetLine, Goal, Task, ViewId } from "../lib/types";
import { fmtClock, fmtDate, fmtMoney, fmtMoneyExact, fmtPct } from "../lib/format";
import "./command.css";

type Risk = {
  id: string;
  severity: "blocked" | "awaiting" | "idle";
  line: string;
  action: string;
  view: ViewId;
  agentId?: string;
  taskId?: string;
};

const ACTIVE_TASKS = new Set(["in_progress", "in_review", "blocked"]);
const STATUS_RANK: Record<Agent["status"], number> = {
  working: 0,
  blocked: 1,
  idle: 2,
  paused: 3,
  offline: 4,
};

function goalProgress(goal: Goal): number {
  if (goal.krs.length === 0) return 0;
  const total = goal.krs.reduce((sum, kr) => sum + Math.min(1, kr.current / Math.max(kr.target, 1)), 0);
  return total / goal.krs.length;
}

function dailyBurnSeries(ledger: { ts: number; cost: number }[], clock: number, days = 14): number[] {
  const end = new Date(clock);
  end.setHours(0, 0, 0, 0);
  return Array.from({ length: days }, (_, i) => {
    const start = end.getTime() - (days - 1 - i) * 86_400_000;
    const stop = start + 86_400_000;
    return ledger.reduce((sum, item) => (item.ts >= start && item.ts < stop ? sum + item.cost : sum), 0);
  });
}

function monthBurn(ledger: { ts: number; cost: number }[], clock: number): number {
  const d = new Date(clock);
  const year = d.getFullYear();
  const month = d.getMonth();
  return ledger.reduce((sum, item) => {
    const ts = new Date(item.ts);
    return ts.getFullYear() === year && ts.getMonth() === month ? sum + item.cost : sum;
  }, 0);
}

function riskList(
  agents: Agent[],
  tasks: Task[],
  budgets: BudgetLine[],
  clock: number,
): Risk[] {
  const risks: Risk[] = [];

  for (const agent of agents) {
    if (agent.monthlyBudget > 0 && agent.spent / agent.monthlyBudget > 0.9) {
      risks.push({
        id: `agent-budget-${agent.id}`,
        severity: "awaiting",
        line: `${agent.name} has used ${fmtPct(agent.spent / agent.monthlyBudget)} of monthly budget.`,
        action: "Open agent",
        view: "agents",
        agentId: agent.id,
      });
    }
    if (agent.kind === "ai" && agent.status === "idle") {
      risks.push({
        id: `agent-idle-${agent.id}`,
        severity: "idle",
        line: `${agent.name} is idle while company work remains queued.`,
        action: "Assign work",
        view: "agents",
        agentId: agent.id,
      });
    }
  }

  for (const task of tasks) {
    if (task.status === "blocked") {
      risks.push({
        id: `task-blocked-${task.id}`,
        severity: "blocked",
        line: `${task.code} is blocked: ${task.title}`,
        action: "Open task",
        view: "work",
        taskId: task.id,
      });
    }
    if (task.dueAt && task.dueAt < clock && task.status !== "done") {
      risks.push({
        id: `task-overdue-${task.id}`,
        severity: "blocked",
        line: `${task.code} is past due since ${fmtDate(task.dueAt)}.`,
        action: "Open task",
        view: "work",
        taskId: task.id,
      });
    }
  }

  for (const budget of budgets) {
    const ratio = budget.spent / Math.max(budget.limit, 1);
    if (ratio > 0.85) {
      risks.push({
        id: `dept-budget-${budget.department}`,
        severity: ratio > 1 ? "blocked" : "awaiting",
        line: `${budget.department} envelope is at ${fmtPct(ratio)}.`,
        action: "Open finance",
        view: "finance",
      });
    }
  }

  return risks;
}

function eventTone(kind: ActivityEvent["kind"]): string {
  return {
    heartbeat: "idle",
    task: "accent",
    delegation: "working",
    spend: "awaiting",
    approval: "review",
    governance: "paused",
    goal: "accent",
    system: "offline",
  }[kind];
}

export function CommandView() {
  const { state, dispatch } = useStore();
  const company = state.companies[state.activeCompanyId];
  const today = new Date(state.clock).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  const agents = useMemo(() => companyAgents(state, company.id), [state.agents, company.id]);
  const tasks = useMemo(() => companyTasks(state, company.id), [state.tasks, company.id]);
  const approvals = useMemo(() => companyApprovals(state, company.id), [state.approvals, company.id]);
  const goals = useMemo(() => selectCompanyGoals(state, company.id), [state.goals, company.id]);

  const pendingApprovals = useMemo(
    () => approvals.filter((a) => a.status === "pending").sort((a, b) => b.createdAt - a.createdAt),
    [approvals],
  );
  const activeTasks = useMemo(() => tasks.filter((t) => ACTIVE_TASKS.has(t.status)), [tasks]);
  const avgProgress = useMemo(() => {
    const scored = goals.filter((g) => g.krs.length > 0);
    if (scored.length === 0) return 0;
    return scored.reduce((sum, goal) => sum + goalProgress(goal), 0) / scored.length;
  }, [goals]);
  const burn = useMemo(() => monthBurn(company.ledger, state.clock), [company.ledger, state.clock]);
  const burnSeries = useMemo(() => dailyBurnSeries(company.ledger, state.clock), [company.ledger, state.clock]);
  const risks = useMemo(() => riskList(agents, tasks, company.budgets, state.clock).slice(0, 8), [agents, tasks, company.budgets, state.clock]);
  const heartbeat = useMemo(
    () => state.activity.filter((event) => event.companyId === company.id).slice(0, 12),
    [state.activity, company.id],
  );
  const alignedGoals = useMemo(() => goals.filter((goal) => goal.level === "company"), [goals]);
  const onDeck = useMemo(
    () => [...agents].sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || a.name.localeCompare(b.name)).slice(0, 8),
    [agents],
  );

  const openAgent = (id: string) => {
    dispatch({ type: "navigate", view: "agents" });
    dispatch({ type: "selectAgent", id });
  };
  const openTask = (id: string) => {
    dispatch({ type: "navigate", view: "work" });
    dispatch({ type: "selectTask", id });
  };
  const followRisk = (risk: Risk) => {
    dispatch({ type: "navigate", view: risk.view });
    if (risk.agentId) dispatch({ type: "selectAgent", id: risk.agentId });
    if (risk.taskId) dispatch({ type: "selectTask", id: risk.taskId });
  };

  return (
    <div className="page command-view">
      <header className="page-head">
        <div>
          <h1>Command</h1>
          <div className="sub">{today} - {company.mission}</div>
        </div>
      </header>

      <Panel>
        <div className="command-kpis">
          <div className="stat">
            <span className="label">{company.northStar.label}</span>
            <span className="value">{company.northStar.value}</span>
            <span className={`delta ${company.northStar.up ? "up" : "down"}`}>{company.northStar.delta}</span>
          </div>
          <div className="stat command-burn-stat">
            <span className="label">Month burn</span>
            <span className="value">{fmtMoney(burn)}</span>
            <span className="delta">of {fmtMoney(company.monthlyBurnLimit)}</span>
            <Sparkline data={burnSeries} width={106} height={28} stroke="var(--st-awaiting)" />
          </div>
          <div className="stat">
            <span className="label">Agents working</span>
            <span className="value">{agents.filter((a) => a.status === "working").length}/{agents.length}</span>
            <span className="delta up">live heartbeats</span>
          </div>
          <button className="stat command-stat-link" onClick={() => dispatch({ type: "navigate", view: "approvals" })}>
            <span className="label">Pending approvals</span>
            <span className="value">{pendingApprovals.length}</span>
            <span className="delta">review queue</span>
          </button>
          <div className="stat">
            <span className="label">Tasks in flight</span>
            <span className="value">{activeTasks.length}</span>
            <span className="delta">working/review/blocked</span>
          </div>
          <div className="stat">
            <span className="label">Avg goal progress</span>
            <span className="value">{fmtPct(avgProgress)}</span>
            <Progress value={avgProgress} />
          </div>
        </div>
      </Panel>

      <div className="command-main">
        <div className="command-left">
          <Panel
            title="Needs you"
            right={<button className="btn ghost sm" onClick={() => dispatch({ type: "navigate", view: "approvals" })}>Review all <ExternalLink size={13} /></button>}
            flush
          >
            {pendingApprovals.length === 0 ? (
              <Empty icon={<ShieldCheck size={18} />} title="No pending approvals" hint="Governance queue is clear." />
            ) : (
              <div className="command-list">
                {pendingApprovals.slice(0, 4).map((approval) => (
                  <div className="command-approval-row" key={approval.id}>
                    <Badge tone="awaiting">{approval.type}</Badge>
                    <div className="grow">
                      <div className="command-row-title">{approval.title}</div>
                      <div className="tiny muted">Requested by {agentName(state, approval.requestedBy)}</div>
                    </div>
                    {approval.amount !== undefined && <span className="mono tiny command-amount">{fmtMoneyExact(approval.amount)}</span>}
                    <button className="btn sm primary" onClick={() => dispatch({ type: "decideApproval", id: approval.id, approve: true })}>
                      <CheckCircle2 size={13} /> Approve
                    </button>
                    <button className="btn sm danger" onClick={() => dispatch({ type: "decideApproval", id: approval.id, approve: false })}>
                      <XCircle size={13} /> Reject
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel title="Risk radar" flush>
            {risks.length === 0 ? (
              <Empty icon={<Gauge size={18} />} title="No risks detected" hint="Budgets, blockers, and deadlines are inside guardrails." />
            ) : (
              <div className="command-list">
                {risks.map((risk) => (
                  <div className="command-risk-row" key={risk.id}>
                    <span className={`command-risk-icon ${risk.severity}`}>
                      <AlertTriangle size={14} />
                    </span>
                    <div className="grow ellip">{risk.line}</div>
                    <button className="btn ghost sm" onClick={() => followRisk(risk)}>{risk.action}</button>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel title="Live heartbeat" flush>
            <div className="command-list">
              {heartbeat.map((event) => {
                const actor = state.agents[event.actorId];
                return (
                  <button
                    key={event.id}
                    className="command-activity-row clickable"
                    onClick={() => event.taskId ? openTask(event.taskId) : actor && openAgent(actor.id)}
                  >
                    <span className="mono tiny command-time">{fmtClock(event.ts)}</span>
                    {actor ? <Avatar agent={actor} size="sm" /> : <span className="command-system-avatar">SY</span>}
                    <span className="grow ellip">{event.message}</span>
                    <Badge tone={eventTone(event.kind)}>{event.kind}</Badge>
                  </button>
                );
              })}
            </div>
          </Panel>
        </div>

        <div className="command-right">
          <Panel
            title="Goal alignment"
            right={<button className="btn ghost sm" onClick={() => dispatch({ type: "navigate", view: "goals" })}>Open</button>}
          >
            <p className="command-mission">{company.mission}</p>
            <div className="command-stack">
              {alignedGoals.map((goal) => {
                const owner = state.agents[goal.ownerId];
                const progress = goalProgress(goal);
                return (
                  <button key={goal.id} className="command-goal-row clickable" onClick={() => dispatch({ type: "navigate", view: "goals" })}>
                    {owner && <Avatar agent={owner} size="sm" />}
                    <span className="grow">
                      <span className="command-row-title">{goal.title}</span>
                      <Progress value={progress} />
                    </span>
                    <span className="mono tiny">{fmtPct(progress)}</span>
                  </button>
                );
              })}
            </div>
          </Panel>

          <Panel
            title="Department envelopes"
            right={<button className="btn ghost sm" onClick={() => dispatch({ type: "navigate", view: "finance" })}>Finance</button>}
          >
            <div className="command-stack">
              {company.budgets.map((budget) => {
                const ratio = budget.spent / Math.max(budget.limit, 1);
                return (
                  <button key={budget.department} className="command-budget-row clickable" onClick={() => dispatch({ type: "navigate", view: "finance" })}>
                    <span className="row">
                      <span>{budget.department}</span>
                      <span className="mono tiny muted">{fmtPct(ratio)}</span>
                    </span>
                    <Progress value={ratio} />
                    <span className="mono tiny muted">{fmtMoneyExact(budget.spent)} / {fmtMoney(budget.limit)}</span>
                  </button>
                );
              })}
            </div>
          </Panel>

          <Panel
            title="On deck"
            right={<button className="btn ghost sm" onClick={() => dispatch({ type: "navigate", view: "agents" })}>Agents</button>}
            flush
          >
            <div className="command-list">
              {onDeck.map((agent) => (
                <button key={agent.id} className="command-agent-row clickable" onClick={() => openAgent(agent.id)}>
                  <Avatar agent={agent} size="sm" />
                  <span className="grow">
                    <span className="command-row-title">{agent.name}</span>
                    <span className="tiny muted ellip">{agent.title}</span>
                  </span>
                  <StatusBadge status={agent.status} />
                </button>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
