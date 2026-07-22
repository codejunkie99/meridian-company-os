import { useMemo, useState } from "react";
import { Clipboard, FileText, TrendingUp } from "lucide-react";
import { Avatar, Badge, Empty, Panel, Progress, Sparkline } from "../components/primitives";
import { agentName, companyAgents, companyApprovals, companyGoals, companyTasks, useStore } from "../lib/store";
import type { Agent, Approval, BudgetLine, Goal, Task } from "../lib/types";
import { fmtDate, fmtMoney, fmtMoneyExact, fmtPct, uid } from "../lib/format";
import "./reports.css";

type ReportTab = "daily" | "weekly";

function goalProgress(goal: Goal): number {
  if (goal.krs.length === 0) return 0;
  const total = goal.krs.reduce((sum, kr) => sum + Math.min(1, kr.current / Math.max(kr.target, 1)), 0);
  return total / goal.krs.length;
}

function ledgerDays(ledger: { ts: number; cost: number }[], clock: number, days: number): { ts: number; cost: number }[] {
  const end = new Date(clock);
  end.setHours(0, 0, 0, 0);
  return Array.from({ length: days }, (_, i) => {
    const start = end.getTime() - (days - 1 - i) * 86_400_000;
    const stop = start + 86_400_000;
    return {
      ts: start,
      cost: ledger.reduce((sum, item) => (item.ts >= start && item.ts < stop ? sum + item.cost : sum), 0),
    };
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

function budgetRiskLines(agents: Agent[], budgets: BudgetLine[]): string[] {
  const agentLines = agents
    .filter((agent) => agent.monthlyBudget > 0 && agent.spent / agent.monthlyBudget > 0.9)
    .map((agent) => `${agent.name} has used ${fmtPct(agent.spent / agent.monthlyBudget)} of ${fmtMoney(agent.monthlyBudget)}.`);
  const deptLines = budgets
    .filter((budget) => budget.spent / Math.max(budget.limit, 1) > 0.85)
    .map((budget) => `${budget.department} has spent ${fmtMoneyExact(budget.spent)} of ${fmtMoney(budget.limit)}.`);
  return [...agentLines, ...deptLines];
}

function plainBrief({
  companyName,
  date,
  burn,
  burnLimit,
  completed,
  blocked,
  overdue,
  pending,
  decisions,
  watch,
}: {
  companyName: string;
  date: string;
  burn: number;
  burnLimit: number;
  completed: Task[];
  blocked: Task[];
  overdue: Task[];
  pending: Approval[];
  decisions: Approval[];
  watch: Task[];
}) {
  return [
    `# ${companyName} daily brief - ${date}`,
    "",
    `Prepared by Meridian.`,
    "",
    `Burn is ${fmtMoneyExact(burn)} against a monthly limit of ${fmtMoney(burnLimit)}.`,
    `${completed.length} completed tasks are in the operating record. ${blocked.length + overdue.length} blockers or overdue items need attention. ${pending.length} approvals are pending.`,
    "",
    "## Completed work",
    ...(completed.length ? completed.map((task) => `- ${task.code}: ${task.title}`) : ["- None recorded."]),
    "",
    "## Decisions",
    ...(decisions.length ? decisions.map((approval) => `- ${approval.status}: ${approval.title}`) : ["- No decided approvals in the record."]),
    "",
    "## Watch list",
    ...(watch.length ? watch.map((task) => `- ${task.code}: ${task.title}`) : ["- No review or near-due tasks tomorrow."]),
  ].join("\n");
}

export function ReportsView() {
  const { state, dispatch } = useStore();
  const company = state.companies[state.activeCompanyId];
  const [tab, setTab] = useState<ReportTab>("daily");

  const agents = useMemo(() => companyAgents(state, company.id), [state.agents, company.id]);
  const tasks = useMemo(() => companyTasks(state, company.id), [state.tasks, company.id]);
  const approvals = useMemo(() => companyApprovals(state, company.id), [state.approvals, company.id]);
  const goals = useMemo(() => companyGoals(state, company.id), [state.goals, company.id]);
  const burn = useMemo(() => monthBurn(company.ledger, state.clock), [company.ledger, state.clock]);
  const dailyLedger = useMemo(() => ledgerDays(company.ledger, state.clock, 14), [company.ledger, state.clock]);
  const date = fmtDate(state.clock);

  const completed = useMemo(() => tasks.filter((task) => task.status === "done"), [tasks]);
  const blocked = useMemo(() => tasks.filter((task) => task.status === "blocked"), [tasks]);
  const overdue = useMemo(() => tasks.filter((task) => task.dueAt && task.dueAt < state.clock && task.status !== "done"), [tasks, state.clock]);
  const pending = useMemo(() => approvals.filter((approval) => approval.status === "pending"), [approvals]);
  const decisions = useMemo(
    () => approvals.filter((approval) => approval.decidedAt).sort((a, b) => (b.decidedAt ?? 0) - (a.decidedAt ?? 0)),
    [approvals],
  );
  const budgetRisks = useMemo(() => budgetRiskLines(agents, company.budgets), [agents, company.budgets]);
  const watch = useMemo(
    () => tasks.filter((task) => task.status === "in_review" || (task.dueAt !== undefined && task.dueAt <= state.clock + 48 * 3_600_000 && task.status !== "done")),
    [tasks, state.clock],
  );
  const topAgents = useMemo(
    () => [...agents].sort((a, b) => b.tasksCompleted - a.tasksCompleted).slice(0, 3),
    [agents],
  );
  const goalRows = useMemo(() => goals.filter((goal) => goal.krs.length > 0).slice(0, 5), [goals]);

  const briefText = useMemo(
    () => plainBrief({
      companyName: company.name,
      date,
      burn,
      burnLimit: company.monthlyBurnLimit,
      completed,
      blocked,
      overdue,
      pending,
      decisions,
      watch,
    }),
    [company.name, company.monthlyBurnLimit, date, burn, completed, blocked, overdue, pending, decisions, watch],
  );

  const copyBrief = async () => {
    try {
      await navigator.clipboard.writeText(briefText);
      dispatch({ type: "addToast", toast: { id: uid("toast"), tone: "ok", title: "Brief copied" } });
    } catch {
      dispatch({ type: "addToast", toast: { id: uid("toast"), tone: "err", title: "Copy failed", body: "Clipboard permission was not available." } });
    }
  };

  return (
    <div className="page reports-view">
      <header className="page-head">
        <div>
          <h1>Reports</h1>
          <div className="sub">Auto-generated executive briefings from live operating state.</div>
        </div>
        <span className="spacer" />
        <div className="seg" aria-label="Report type">
          <button className={tab === "daily" ? "on" : ""} onClick={() => setTab("daily")}>Daily brief</button>
          <button className={tab === "weekly" ? "on" : ""} onClick={() => setTab("weekly")}>Weekly digest</button>
        </div>
        <button className="btn" onClick={copyBrief}>
          <Clipboard size={14} /> Copy brief
        </button>
      </header>

      {tab === "daily" ? (
        <div className="reports-grid">
          <section className="reports-title panel">
            <div>
              <div className="tiny muted">Prepared by Meridian</div>
              <h2>{company.name} daily brief</h2>
              <div className="mono muted">{date}</div>
            </div>
            <Badge tone={pending.length > 0 ? "awaiting" : "accent"}>{pending.length} approvals pending</Badge>
          </section>

          <Panel title="Executive summary">
            <div className="reports-copy">
              <p>Burn is <span className="mono">{fmtMoneyExact(burn)}</span> against a monthly limit of <span className="mono">{fmtMoney(company.monthlyBurnLimit)}</span>.</p>
              <p><span className="mono">{completed.length}</span> completed tasks are in the operating record, with <span className="mono">{blocked.length + overdue.length}</span> blocker or overdue signals.</p>
              <p><span className="mono">{pending.length}</span> approvals need an operator decision. Goal progress averages <span className="mono">{fmtPct(goalRows.reduce((sum, goal) => sum + goalProgress(goal), 0) / Math.max(goalRows.length, 1))}</span>.</p>
            </div>
          </Panel>

          <Panel title="Completed work" flush>
            {completed.length === 0 ? (
              <Empty icon={<FileText size={18} />} title="No completed tasks" hint="Completed work will appear here as tasks close." />
            ) : (
              <div className="reports-list">
                {completed.map((task) => (
                  <button key={task.id} className="reports-task-row clickable" onClick={() => { dispatch({ type: "navigate", view: "work" }); dispatch({ type: "selectTask", id: task.id }); }}>
                    <span className="mono tiny">{task.code}</span>
                    <span className="grow ellip">{task.title}</span>
                    <span className="muted tiny">{agentName(state, task.assigneeId)}</span>
                  </button>
                ))}
              </div>
            )}
          </Panel>

          <Panel title="Blockers & risks">
            <div className="reports-sentences">
              {[...blocked.map((task) => `${task.code} is blocked: ${task.title}.`), ...overdue.map((task) => `${task.code} is overdue since ${task.dueAt ? fmtDate(task.dueAt) : "today"}.`), ...budgetRisks].length === 0 ? (
                <p className="muted">No blocker, overdue, or budget risk is currently above threshold.</p>
              ) : (
                [...blocked.map((task) => `${task.code} is blocked: ${task.title}.`), ...overdue.map((task) => `${task.code} is overdue since ${task.dueAt ? fmtDate(task.dueAt) : "today"}.`), ...budgetRisks].map((line) => <p key={line}>{line}</p>)
              )}
            </div>
          </Panel>

          <Panel title="Spend by department">
            <div className="reports-stack">
              {company.budgets.map((budget) => {
                const ratio = budget.spent / Math.max(budget.limit, 1);
                return (
                  <button key={budget.department} className="reports-budget-row clickable" onClick={() => dispatch({ type: "navigate", view: "finance" })}>
                    <span className="row"><b>{budget.department}</b><span className="mono tiny muted">{fmtMoneyExact(budget.spent)} / {fmtMoney(budget.limit)}</span></span>
                    <Progress value={ratio} />
                  </button>
                );
              })}
            </div>
          </Panel>

          <Panel title="Decisions" flush>
            <div className="reports-list">
              {decisions.map((approval) => (
                <div key={approval.id} className="reports-decision-row">
                  <Badge tone={approval.status === "approved" ? "accent" : "blocked"}>{approval.status}</Badge>
                  <span className="grow ellip">{approval.title}</span>
                  <span className="tiny muted">by {approval.decidedBy ?? "Unknown"}</span>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="Watch list for tomorrow" flush>
            <div className="reports-list">
              {watch.map((task) => (
                <button key={task.id} className="reports-task-row clickable" onClick={() => { dispatch({ type: "navigate", view: "work" }); dispatch({ type: "selectTask", id: task.id }); }}>
                  <span className="mono tiny">{task.code}</span>
                  <span className="grow ellip">{task.title}</span>
                  <Badge tone={task.status === "in_review" ? "review" : "awaiting"}>{task.status}</Badge>
                </button>
              ))}
            </div>
          </Panel>
        </div>
      ) : (
        <div className="reports-grid">
          <section className="reports-title panel">
            <div>
              <div className="tiny muted">Prepared by Meridian</div>
              <h2>{company.name} weekly digest</h2>
              <div className="mono muted">{fmtDate(dailyLedger[0]?.ts ?? state.clock)} - {date}</div>
            </div>
            <Badge tone="accent"><TrendingUp size={13} /> Live aggregate</Badge>
          </section>

          <Panel title="Burn trend">
            <div className="reports-chart-row">
              <Sparkline data={dailyLedger.map((day) => day.cost)} width={180} height={44} stroke="var(--accent)" />
              <div>
                <div className="mono reports-big">{fmtMoneyExact(dailyLedger.reduce((sum, day) => sum + day.cost, 0))}</div>
                <div className="tiny muted">Last <span className="mono">{dailyLedger.length}</span> days ledger spend</div>
              </div>
            </div>
            <div className="reports-bars">
              {dailyLedger.map((day) => {
                const max = Math.max(...dailyLedger.map((item) => item.cost), 1);
                return (
                  <span key={day.ts} className="reports-bar" title={`${fmtDate(day.ts)} ${fmtMoneyExact(day.cost)}`}>
                    <i style={{ height: `${Math.max(8, (day.cost / max) * 100)}%` }} />
                  </span>
                );
              })}
            </div>
          </Panel>

          <Panel title="Top agents by completed work" flush>
            <div className="reports-list">
              {topAgents.map((agent) => (
                <button key={agent.id} className="reports-agent-row clickable" onClick={() => { dispatch({ type: "navigate", view: "agents" }); dispatch({ type: "selectAgent", id: agent.id }); }}>
                  <Avatar agent={agent} size="sm" />
                  <span className="grow"><span className="reports-agent-name">{agent.name}</span><span className="tiny muted ellip">{agent.title}</span></span>
                  <span className="mono">{agent.tasksCompleted}</span>
                </button>
              ))}
            </div>
          </Panel>

          <Panel title="Spend by department">
            <div className="reports-stack">
              {company.budgets.map((budget) => {
                const ratio = budget.spent / Math.max(budget.limit, 1);
                return (
                  <button key={budget.department} className="reports-budget-row clickable" onClick={() => dispatch({ type: "navigate", view: "finance" })}>
                    <span className="row"><b>{budget.department}</b><span className="mono tiny muted">{fmtMoneyExact(budget.spent)}</span></span>
                    <Progress value={ratio} />
                  </button>
                );
              })}
            </div>
          </Panel>

          <Panel title="Goal progress movement" flush>
            <div className="reports-list">
              {goalRows.map((goal) => {
                const progress = goalProgress(goal);
                return (
                  <button key={goal.id} className="reports-goal-row clickable" onClick={() => dispatch({ type: "navigate", view: "goals" })}>
                    <span className="grow ellip">{goal.title}</span>
                    <Progress value={progress} />
                    <span className="mono tiny">{fmtPct(progress)}</span>
                  </button>
                );
              })}
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}
