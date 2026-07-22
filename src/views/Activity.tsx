import { useMemo, useState } from "react";
import { CheckCircle2, Download, LoaderCircle, ScrollText, Search, SquareTerminal, XCircle } from "lucide-react";
import { Avatar, Badge, Empty } from "../components/primitives";
import { agentName, companyAgents, useStore } from "../lib/store";
import type { ActivityEvent, ActivityKind, RunSource, RunStatus } from "../lib/types";
import { fmtClock, fmtDate, fmtMoneyExact, fmtNum } from "../lib/format";
import "./activity.css";

const KINDS: ("all" | ActivityKind)[] = [
  "all",
  "heartbeat",
  "task",
  "delegation",
  "spend",
  "approval",
  "governance",
  "goal",
  "system",
];

const KIND_TONE: Record<ActivityKind, string> = {
  task: "accent",
  spend: "awaiting",
  approval: "review",
  governance: "paused",
  heartbeat: "idle",
  delegation: "working",
  goal: "accent",
  system: "offline",
};

const RUN_SOURCE_TONE: Record<RunSource, string> = {
  manual: "working",
  autopilot: "awaiting",
  space: "review",
  founding: "accent",
};

type DayGroup = {
  day: string;
  events: ActivityEvent[];
};

function formatDuration(durationMs?: number) {
  if (durationMs === undefined) return "--";
  const seconds = Math.max(0, Math.round(durationMs / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}m ${rest.toString().padStart(2, "0")}s`;
}

function runStatusIcon(status: RunStatus) {
  switch (status) {
    case "running":
      return <LoaderCircle className="activity-run-status running" size={14} />;
    case "done":
      return <CheckCircle2 className="activity-run-status done" size={14} />;
    case "error":
      return <XCircle className="activity-run-status error" size={14} />;
    default: {
      const _exhaustive: never = status;
      throw new Error(`Unhandled run status: ${_exhaustive}`);
    }
  }
}

function groupByDay(events: ActivityEvent[]): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const event of events) {
    const day = fmtDate(event.ts);
    const last = groups[groups.length - 1];
    if (last?.day === day) {
      last.events.push(event);
    } else {
      groups.push({ day, events: [event] });
    }
  }
  return groups;
}

export function ActivityView() {
  const { state, dispatch } = useStore();
  const company = state.companies[state.activeCompanyId];
  const [kind, setKind] = useState<"all" | ActivityKind>("all");
  const [query, setQuery] = useState("");
  const [actor, setActor] = useState("all");

  const agents = useMemo(() => companyAgents(state, company.id), [state.agents, company.id]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.activity
      .filter((event) => event.companyId === company.id)
      .filter((event) => kind === "all" || event.kind === kind)
      .filter((event) => actor === "all" || event.actorId === actor)
      .filter((event) => {
        if (!q) return true;
        return `${event.message} ${event.kind} ${agentName(state, event.actorId)} ${event.amount ?? ""}`.toLowerCase().includes(q);
      });
  }, [state.activity, state.agents, company.id, kind, actor, query]);
  const visible = filtered.slice(0, 150);
  const groups = useMemo(() => groupByDay(visible), [visible]);
  const recentRuns = useMemo(
    () =>
      Object.values(state.runs)
        .filter((run) => run.companyId === company.id)
        .sort((a, b) => b.startedAt - a.startedAt)
        .slice(0, 20),
    [state.runs, company.id],
  );

  const openEvent = (event: ActivityEvent) => {
    if (event.taskId) {
      dispatch({ type: "navigate", view: "work" });
      dispatch({ type: "selectTask", id: event.taskId });
      return;
    }
    if (state.agents[event.actorId]) {
      dispatch({ type: "navigate", view: "agents" });
      dispatch({ type: "selectAgent", id: event.actorId });
    }
  };

  const exportEvents = () => {
    const payload = JSON.stringify(filtered, null, 2);
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${company.name.toLowerCase()}-activity.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="page activity-view">
      <header className="page-head">
        <div>
          <h1>Activity</h1>
          <div className="sub">Immutable audit log - every heartbeat, decision, and dollar, traced.</div>
        </div>
        <span className="spacer" />
        <button className="btn" onClick={exportEvents}>
          <Download size={14} /> Export
        </button>
      </header>

      <section className="panel activity-filters">
        <div className="seg" aria-label="Activity kind filter">
          {KINDS.map((item) => (
            <button key={item} className={kind === item ? "on" : ""} onClick={() => setKind(item)}>
              {item}
            </button>
          ))}
        </div>
        <label className="activity-search">
          <Search size={14} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search messages, actors, amounts"
            aria-label="Search activity"
          />
        </label>
        <select value={actor} onChange={(event) => setActor(event.target.value)} aria-label="Filter actor">
          <option value="all">All actors</option>
          {agents.map((item) => (
            <option key={item.id} value={item.id}>{item.name}</option>
          ))}
        </select>
      </section>

      <div className="activity-content">
        <section className="panel activity-log">
          {visible.length === 0 ? (
            <Empty icon={<ScrollText size={18} />} title="No events match" hint="Adjust the kind, actor, or search filter." />
          ) : (
            <>
              {groups.map((group) => (
                <div className="activity-day" key={group.day}>
                  <div className="activity-day-head mono">{group.day}</div>
                  {group.events.map((event) => {
                    const actorRecord = state.agents[event.actorId];
                    return (
                      <button key={event.id} className="activity-row clickable" onClick={() => openEvent(event)}>
                        <span className="mono tiny activity-time">{fmtClock(event.ts)}</span>
                        <Badge tone={KIND_TONE[event.kind]}>{event.kind}</Badge>
                        {actorRecord && <Avatar agent={actorRecord} size="sm" />}
                        <span className="activity-actor ellip">{agentName(state, event.actorId)}</span>
                        <span className="grow ellip">{event.message}</span>
                        {event.amount !== undefined && <span className="mono tiny activity-amount">{fmtMoneyExact(event.amount)}</span>}
                      </button>
                    );
                  })}
                </div>
              ))}
              <footer className="activity-footer tiny muted">
                Showing <span className="mono">{visible.length}</span> of <span className="mono">{filtered.length}</span> events
              </footer>
            </>
          )}
        </section>

        <aside className="panel activity-runs" aria-label="Recent agent runs">
          <div className="activity-runs-head">
            <div>
              <h2>Runs</h2>
              <div className="tiny muted">Recent local executions</div>
            </div>
            <span className="mono tiny muted">{recentRuns.length}/20</span>
          </div>
          {recentRuns.length === 0 ? (
            <Empty icon={<SquareTerminal size={18} />} title="No runs yet" hint="Run a task from Work, Space, or autopilot." />
          ) : (
            <div className="activity-run-list">
              {recentRuns.map((run) => {
                const task = state.tasks[run.taskId];
                const agent = state.agents[run.agentId];
                const duration = run.status === "running"
                  ? formatDuration(state.clock - run.startedAt)
                  : formatDuration(run.durationMs);
                return (
                  <button
                    key={run.id}
                    className="activity-run-row clickable"
                    onClick={() => {
                      dispatch({ type: "navigate", view: "work" });
                      dispatch({ type: "selectTask", id: run.taskId });
                    }}
                  >
                    {runStatusIcon(run.status)}
                    <span className="activity-run-main">
                      <span className="activity-run-title ellip">{agent?.name ?? run.agentId}</span>
                      <span className="mono tiny muted">{task?.code ?? run.taskId}</span>
                    </span>
                    <Badge tone={RUN_SOURCE_TONE[run.source]}>{run.source}</Badge>
                    <span className="mono tiny muted">{duration}</span>
                    <span className="mono tiny">{fmtNum(run.tokens ?? 0)} tok</span>
                    <span className="mono tiny activity-run-cost">{fmtMoneyExact(run.costUsd ?? 0)}</span>
                  </button>
                );
              })}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
