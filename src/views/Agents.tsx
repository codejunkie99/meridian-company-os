import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  Check,
  Inbox,
  Pause,
  Pencil,
  Play,
  UserPlus,
  X,
} from "lucide-react";
import type { Agent, AgentKind, AgentStatus, Task, TaskStatus } from "../lib/types";
import { agentName, companyAgents, companyTasks, useStore } from "../lib/store";
import {
  fmtDate,
  fmtMoney,
  fmtMoneyExact,
  fmtNum,
  fmtPct,
  relTime,
} from "../lib/format";
import { Avatar, Badge, Empty, KV, Progress, StatusBadge } from "../components/primitives";
import { SKILLS } from "../lib/skills";
import "./agents.css";

type FilterKey = "all" | "ai" | "human" | "working" | "pausedIdle";
type SortKey = "agent" | "status" | "runtime" | "heartbeat" | "success" | "tasks" | "cost" | "budget";
type SortDir = "asc" | "desc";

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: "all", label: "All" },
  { key: "ai", label: "AI" },
  { key: "human", label: "Human" },
  { key: "working", label: "Working" },
  { key: "pausedIdle", label: "Paused or idle" },
];

const RUNTIMES = ["Kimi Code", "Claude Code", "Codex", "OpenClaw", "Cursor", "Bash", "HTTP"] as const;
const HEARTBEATS = ["every 5m", "every 10m", "every 15m", "every 20m", "every 30m", "every 1h", "on demand", "weekly"] as const;

const STATUS_RANK: Record<AgentStatus, number> = {
  working: 0,
  blocked: 1,
  idle: 2,
  paused: 3,
  offline: 4,
};

const TASK_TONE: Record<TaskStatus, string> = {
  backlog: "offline",
  todo: "idle",
  in_progress: "working",
  in_review: "review",
  blocked: "blocked",
  done: "done",
};

const TASK_LABEL: Record<TaskStatus, string> = {
  backlog: "Backlog",
  todo: "Todo",
  in_progress: "In progress",
  in_review: "In review",
  blocked: "Blocked",
  done: "Done",
};

function costPerTask(agent: Agent) {
  return agent.monthlyBudget > 0 ? agent.spent / Math.max(agent.tasksCompleted, 1) : 0;
}

function sortValue(agent: Agent, key: SortKey): string | number {
  switch (key) {
    case "agent":
      return agent.name;
    case "status":
      return STATUS_RANK[agent.status];
    case "runtime":
      return `${agent.runtime ?? ""} ${agent.model ?? ""}`;
    case "heartbeat":
      return agent.heartbeat;
    case "success":
      return agent.successRate;
    case "tasks":
      return agent.tasksCompleted;
    case "cost":
      return costPerTask(agent);
    case "budget":
      return agent.spent;
    default:
      return agent.name;
  }
}

function compareAgents(a: Agent, b: Agent, key: SortKey, dir: SortDir) {
  const av = sortValue(a, key);
  const bv = sortValue(b, key);
  let result = 0;
  if (typeof av === "number" && typeof bv === "number") {
    result = av - bv;
  } else {
    result = String(av).localeCompare(String(bv));
  }
  if (result === 0) result = a.name.localeCompare(b.name);
  return dir === "asc" ? result : -result;
}

function SortIcon({ active, dir }: { active: boolean; dir: SortDir }) {
  if (!active) return <ArrowUpDown size={13} />;
  return dir === "asc" ? <ArrowUp size={13} /> : <ArrowDown size={13} />;
}

function TaskBadge({ status }: { status: TaskStatus }) {
  return <Badge tone={TASK_TONE[status]} dot>{TASK_LABEL[status]}</Badge>;
}

function HireAgentModal({
  agents,
  departments,
  skillNames,
  onClose,
  onHire,
}: {
  agents: Agent[];
  departments: string[];
  skillNames: string[];
  onClose: () => void;
  onHire: (agent: {
    name: string;
    title: string;
    department: string;
    kind: AgentKind;
    runtime: string;
    model?: string;
    managerId?: string;
    monthlyBudget: number;
    heartbeat: string;
    skills: string[];
  }) => void;
}) {
  const nameRef = useRef<HTMLInputElement | null>(null);
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [department, setDepartment] = useState(departments[0] ?? "");
  const [kind, setKind] = useState<AgentKind>("ai");
  const [runtime, setRuntime] = useState<(typeof RUNTIMES)[number]>("Kimi Code");
  const [model, setModel] = useState("");
  const [managerId, setManagerId] = useState("");
  const [monthlyBudget, setMonthlyBudget] = useState("300");
  const [heartbeat, setHeartbeat] = useState<(typeof HEARTBEATS)[number]>("every 15m");
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);

  useEffect(() => {
    nameRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const toggleSkill = (skill: string) => {
    setSelectedSkills((current) =>
      current.includes(skill) ? current.filter((item) => item !== skill) : [...current, skill],
    );
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedTitle = title.trim();
    if (!trimmedName || !trimmedTitle) return;
    onHire({
      name: trimmedName,
      title: trimmedTitle,
      department: department.trim() || "Operations",
      kind,
      runtime: kind === "human" ? "Human" : runtime,
      model: kind === "ai" ? model.trim() || undefined : undefined,
      managerId: managerId || undefined,
      monthlyBudget: Number(monthlyBudget) || 0,
      heartbeat,
      skills: selectedSkills,
    });
  };

  return (
    <div className="modal-scrim" onMouseDown={onClose}>
      <form className="modal-panel agents-hire-modal" onMouseDown={(event) => event.stopPropagation()} onSubmit={submit}>
        <div className="modal-head">
          <div>
            <h2>Hire</h2>
            <div className="tiny muted">Add a human operator or AI agent to the roster.</div>
          </div>
          <button className="btn ghost sm" type="button" onClick={onClose} aria-label="Close">
            <X size={14} />
          </button>
        </div>

        <div className="agents-form-grid">
          <label className="field">
            <span>Name</span>
            <input ref={nameRef} value={name} onChange={(event) => setName(event.target.value)} required />
          </label>
          <label className="field">
            <span>Title</span>
            <input value={title} onChange={(event) => setTitle(event.target.value)} required />
          </label>
        </div>

        <label className="field">
          <span>Department</span>
          <input list="agents-departments" value={department} onChange={(event) => setDepartment(event.target.value)} />
          <datalist id="agents-departments">
            {departments.map((dept) => (
              <option key={dept} value={dept} />
            ))}
          </datalist>
        </label>

        <label className="field">
          <span>Kind</span>
          <span className="seg">
            <button className={kind === "ai" ? "on" : ""} type="button" onClick={() => setKind("ai")}>
              AI agent
            </button>
            <button className={kind === "human" ? "on" : ""} type="button" onClick={() => setKind("human")}>
              Human
            </button>
          </span>
        </label>

        {kind === "ai" && (
          <div className="agents-form-grid">
            <label className="field">
              <span>Runtime</span>
              <select value={runtime} onChange={(event) => setRuntime(event.target.value as (typeof RUNTIMES)[number])}>
                {RUNTIMES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Model</span>
              <input
                value={model}
                onChange={(event) => setModel(event.target.value)}
                placeholder="k3, claude-opus-4.7, gpt-5.5"
              />
            </label>
          </div>
        )}

        <div className="agents-form-grid">
          <label className="field">
            <span>Reports to</span>
            <select value={managerId} onChange={(event) => setManagerId(event.target.value)}>
              <option value="">None</option>
              {agents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Monthly budget</span>
            <input type="number" value={monthlyBudget} onChange={(event) => setMonthlyBudget(event.target.value)} />
          </label>
        </div>

        <label className="field">
          <span>Heartbeat</span>
          <select value={heartbeat} onChange={(event) => setHeartbeat(event.target.value as (typeof HEARTBEATS)[number])}>
            {HEARTBEATS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>

        <div className="field">
          <span>Skills</span>
          <div className="agents-skill-picker">
            {skillNames.map((skill) => (
              <label className={`skill-chip ${selectedSkills.includes(skill) ? "on" : ""}`} key={skill}>
                <input
                  checked={selectedSkills.includes(skill)}
                  onChange={() => toggleSkill(skill)}
                  type="checkbox"
                />
                {skill}
              </label>
            ))}
          </div>
        </div>

        <div className="modal-actions">
          <button className="btn ghost" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" type="submit" disabled={!name.trim() || !title.trim()}>
            <UserPlus size={14} /> Hire
          </button>
        </div>
      </form>
    </div>
  );
}

function AgentEditForm({
  agent,
  agents,
  departments,
  onCancel,
  onSave,
}: {
  agent: Agent;
  agents: Agent[];
  departments: string[];
  onCancel: () => void;
  onSave: (patch: {
    title: string;
    department: string;
    managerId?: string;
    monthlyBudget: number;
    heartbeat: string;
    runtime?: string;
    model?: string;
  }) => void;
}) {
  const [title, setTitle] = useState(agent.title);
  const [department, setDepartment] = useState(agent.department);
  const [managerId, setManagerId] = useState(agent.managerId ?? "");
  const [monthlyBudget, setMonthlyBudget] = useState(String(agent.monthlyBudget));
  const [heartbeat, setHeartbeat] = useState(agent.heartbeat);
  const [runtime, setRuntime] = useState(agent.runtime ?? "Kimi Code");
  const [model, setModel] = useState(agent.model ?? "");

  useEffect(() => {
    setTitle(agent.title);
    setDepartment(agent.department);
    setManagerId(agent.managerId ?? "");
    setMonthlyBudget(String(agent.monthlyBudget));
    setHeartbeat(agent.heartbeat);
    setRuntime(agent.runtime ?? "Kimi Code");
    setModel(agent.model ?? "");
  }, [agent]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) return;
    onSave({
      title: trimmedTitle,
      department: department.trim() || agent.department,
      managerId: managerId || undefined,
      monthlyBudget: Number(monthlyBudget) || 0,
      heartbeat,
      runtime: agent.kind === "ai" ? runtime : "Human",
      model: agent.kind === "ai" ? model.trim() || undefined : undefined,
    });
  };

  return (
    <form className="agents-edit-form" onSubmit={submit}>
      <label className="field">
        <span>Title</span>
        <input value={title} onChange={(event) => setTitle(event.target.value)} required />
      </label>
      <div className="agents-form-grid">
        <label className="field">
          <span>Department</span>
          <input list="agents-edit-departments" value={department} onChange={(event) => setDepartment(event.target.value)} />
          <datalist id="agents-edit-departments">
            {departments.map((dept) => (
              <option key={dept} value={dept} />
            ))}
          </datalist>
        </label>
        <label className="field">
          <span>Reports to</span>
          <select value={managerId} onChange={(event) => setManagerId(event.target.value)}>
            <option value="">None</option>
            {agents
              .filter((item) => item.id !== agent.id)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
          </select>
        </label>
      </div>
      <div className="agents-form-grid">
        <label className="field">
          <span>Monthly budget</span>
          <input type="number" value={monthlyBudget} onChange={(event) => setMonthlyBudget(event.target.value)} />
        </label>
        <label className="field">
          <span>Heartbeat</span>
          <select value={heartbeat} onChange={(event) => setHeartbeat(event.target.value)}>
            {HEARTBEATS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
      </div>
      {agent.kind === "ai" && (
        <div className="agents-form-grid">
          <label className="field">
            <span>Runtime</span>
            <select value={runtime} onChange={(event) => setRuntime(event.target.value)}>
              {RUNTIMES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Model</span>
            <input value={model} onChange={(event) => setModel(event.target.value)} />
          </label>
        </div>
      )}
      <div className="row">
        <button className="btn primary sm" type="submit">
          <Check size={13} /> Save
        </button>
        <button className="btn ghost sm" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function AgentDrawer({
  agent,
  agents,
  departments,
  manager,
  tasks,
  now,
  onClose,
}: {
  agent: Agent;
  agents: Agent[];
  departments: string[];
  manager: string;
  tasks: Task[];
  now: number;
  onClose: () => void;
}) {
  const { state, dispatch } = useStore();
  const [editing, setEditing] = useState(false);
  const [confirmTerminate, setConfirmTerminate] = useState(false);
  const dayOfMonth = new Date(now).getDate();
  const projection = dayOfMonth > 0 ? agent.spent * (30 / dayOfMonth) : agent.spent;
  const budgetRatio = agent.monthlyBudget > 0 ? agent.spent / agent.monthlyBudget : 0;
  const projectionRatio = agent.monthlyBudget > 0 ? projection / agent.monthlyBudget : 0;
  const recent = useMemo(
    () =>
      state.activity
        .filter((event) => event.companyId === state.activeCompanyId && event.actorId === agent.id)
        .slice(0, 6),
    [agent.id, state.activity, state.activeCompanyId],
  );

  const openTask = (task: Task) => {
    dispatch({ type: "navigate", view: "work" });
    dispatch({ type: "selectTask", id: task.id });
    onClose();
  };

  return (
    <>
      <button className="drawer-scrim" aria-label="Close agent dossier" onClick={onClose} />
      <aside className="drawer" aria-label={`${agent.name} dossier`}>
        <header className="drawer-head">
          <Avatar agent={agent} size="lg" />
          <div className="grow">
            <div className="agents-drawer-title">{agent.name}</div>
            <div className="tiny muted">{agent.title}</div>
            <div className="agents-drawer-status">
              <StatusBadge status={agent.status} />
            </div>
          </div>
          <button className="btn ghost sm" onClick={onClose} aria-label="Close">
            <X size={14} />
          </button>
        </header>

        <div className="drawer-body">
          <div className="agents-drawer-tools">
            <button className="btn ghost sm" type="button" onClick={() => setEditing((current) => !current)}>
              <Pencil size={13} /> Edit
            </button>
          </div>

          {editing && (
            <section className="agents-dossier-section">
              <AgentEditForm
                agent={agent}
                agents={agents}
                departments={departments}
                onCancel={() => setEditing(false)}
                onSave={(patch) => {
                  dispatch({ type: "updateAgent", id: agent.id, patch });
                  setEditing(false);
                }}
              />
            </section>
          )}

          <section className="agents-dossier-section">
            <KV k="Runtime" v={<span className="mono">{agent.runtime ?? "-"}</span>} />
            <KV k="Model" v={<span className="mono">{agent.model ?? "-"}</span>} />
            <KV k="Heartbeat" v={<span className="mono">{agent.heartbeat}</span>} />
            <KV k="Department" v={agent.department} />
            <KV k="Manager" v={manager} />
            <KV k="Hired" v={<span className="mono">{fmtDate(new Date(agent.hiredAt).getTime())}</span>} />
          </section>

          <section className="agents-dossier-section">
            <h3>Skills</h3>
            <div className="agents-chip-row">
              {agent.skills.map((skill) => (
                <span className="badge" key={skill}>
                  {skill}
                </span>
              ))}
            </div>
          </section>

          <section className="agents-dossier-section">
            <h3>Budget</h3>
            {agent.monthlyBudget > 0 ? (
              <div className="agents-budget-stack">
                <Progress value={budgetRatio} />
                <div className="row">
                  <span className="mono tiny">
                    {fmtMoneyExact(agent.spent)} / {fmtMoneyExact(agent.monthlyBudget)}
                  </span>
                  <span className="grow" />
                  <Badge tone={projectionRatio > 1 ? "blocked" : projectionRatio > 0.85 ? "awaiting" : "working"} dot>
                    projected {fmtMoney(projection)}
                  </Badge>
                </div>
              </div>
            ) : (
              <div className="tiny muted">No monthly model budget.</div>
            )}
          </section>

          <section className="agents-dossier-section">
            <h3>Open tasks</h3>
            <div className="agents-task-list">
              {tasks.length > 0 ? (
                tasks.map((task) => (
                  <button className="agents-task" key={task.id} onClick={() => openTask(task)}>
                    <span className="mono tiny">{task.code}</span>
                    <span className="ellip">{task.title}</span>
                    <TaskBadge status={task.status} />
                    <Progress value={task.progress} tone={task.status === "blocked" ? "over" : undefined} />
                    <ArrowRight size={14} />
                  </button>
                ))
              ) : (
                <div className="tiny muted">No open work assigned.</div>
              )}
            </div>
          </section>

          <section className="agents-dossier-section">
            <h3>Recent activity</h3>
            <div className="agents-activity-list">
              {recent.length > 0 ? (
                recent.map((event) => (
                  <div className="agents-activity" key={event.id}>
                    <span className="mono tiny muted">{relTime(event.ts, now)}</span>
                    <span className="tiny">{event.message}</span>
                  </div>
                ))
              ) : (
                <div className="tiny muted">No recent activity for this agent.</div>
              )}
            </div>
          </section>

          {agent.kind === "ai" && (
            <footer className="agents-drawer-actions">
              <button
                className="btn danger"
                disabled={agent.status === "paused"}
                onClick={() => dispatch({ type: "pauseAgent", id: agent.id })}
              >
                <Pause size={14} /> Pause agent
              </button>
              <button
                className="btn"
                disabled={agent.status !== "paused"}
                onClick={() => dispatch({ type: "resumeAgent", id: agent.id })}
              >
                <Play size={14} /> Resume agent
              </button>
            </footer>
          )}

          {agent.status !== "offline" && (
            <div className="agents-terminate-zone">
              {confirmTerminate ? (
                <div className="row">
                  <button
                    className="btn sm danger"
                    type="button"
                    onClick={() => {
                      dispatch({ type: "terminateAgent", id: agent.id });
                      setConfirmTerminate(false);
                    }}
                  >
                    Confirm terminate
                  </button>
                  <button className="btn sm ghost" type="button" onClick={() => setConfirmTerminate(false)}>
                    Cancel
                  </button>
                </div>
              ) : (
                <button className="btn sm danger" type="button" onClick={() => setConfirmTerminate(true)}>
                  Terminate
                </button>
              )}
            </div>
          )}
        </div>
      </aside>
    </>
  );
}

export function AgentsView() {
  const { state, dispatch } = useStore();
  const [filter, setFilter] = useState<FilterKey>("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: "budget", dir: "desc" });
  const [openAgentId, setOpenAgentId] = useState<string | undefined>();
  const [hireOpen, setHireOpen] = useState(false);
  const agents = useMemo(
    () => companyAgents(state, state.activeCompanyId),
    [state.agents, state.activeCompanyId],
  );
  const tasks = useMemo(
    () => companyTasks(state, state.activeCompanyId),
    [state.tasks, state.activeCompanyId],
  );
  const stats = useMemo(() => {
    const total = agents.length;
    const avgSuccess = total > 0 ? agents.reduce((sum, agent) => sum + agent.successRate, 0) / total : 0;
    const monthlyPayroll = agents.reduce((sum, agent) => sum + agent.monthlyBudget, 0);
    const spent = agents.reduce((sum, agent) => sum + agent.spent, 0);
    return { total, avgSuccess, monthlyPayroll, spent };
  }, [agents]);
  const visibleAgents = useMemo(() => {
    const filtered = agents.filter((agent) => {
      if (filter === "ai") return agent.kind === "ai";
      if (filter === "human") return agent.kind === "human";
      if (filter === "working") return agent.status === "working";
      if (filter === "pausedIdle") return agent.status === "paused" || agent.status === "idle";
      return true;
    });
    return [...filtered].sort((a, b) => compareAgents(a, b, sort.key, sort.dir));
  }, [agents, filter, sort]);
  const departments = useMemo(
    () => [...new Set(agents.map((agent) => agent.department))].sort((a, b) => a.localeCompare(b)),
    [agents],
  );
  const skillNames = useMemo(
    () => [...SKILLS, ...state.customSkills].map((skill) => skill.name).sort((a, b) => a.localeCompare(b)),
    [state.customSkills],
  );
  const openAgent = openAgentId ? state.agents[openAgentId] : undefined;
  const activeOpenAgent =
    openAgent && openAgent.companyId === state.activeCompanyId ? openAgent : undefined;
  const openTasks = useMemo(
    () =>
      activeOpenAgent
        ? tasks
            .filter((task) => task.assigneeId === activeOpenAgent.id && task.status !== "done")
            .sort((a, b) => b.updatedAt - a.updatedAt)
        : [],
    [activeOpenAgent, tasks],
  );

  useEffect(() => {
    if (state.selectedAgentId && agents.some((agent) => agent.id === state.selectedAgentId)) {
      setOpenAgentId(state.selectedAgentId);
    }
  }, [agents, state.selectedAgentId]);

  const toggleSort = (key: SortKey) => {
    setSort((current) => ({
      key,
      dir: current.key === key && current.dir === "desc" ? "asc" : "desc",
    }));
  };

  const openDossier = (agent: Agent) => {
    setOpenAgentId(agent.id);
    dispatch({ type: "selectAgent", id: agent.id });
  };

  const closeDossier = () => {
    setOpenAgentId(undefined);
    dispatch({ type: "selectAgent", id: undefined });
  };

  const hireAgent = (agent: {
    name: string;
    title: string;
    department: string;
    kind: AgentKind;
    runtime: string;
    model?: string;
    managerId?: string;
    monthlyBudget: number;
    heartbeat: string;
    skills: string[];
  }) => {
    dispatch({ type: "hireAgent", ...agent });
    setHireOpen(false);
  };

  const sortHeader = (key: SortKey, label: string) => (
    <button className="agents-sort" onClick={() => toggleSort(key)}>
      {label}
      <SortIcon active={sort.key === key} dir={sort.dir} />
    </button>
  );

  return (
    <div className="page agents-page">
      <div className="page-head agents-head">
        <div>
          <h1>Agents</h1>
          <div className="sub">Every employee - human or model - with a job, a budget, and a heartbeat.</div>
        </div>
        <div className="spacer" />
        <button className="btn primary" type="button" onClick={() => setHireOpen(true)}>
          <UserPlus size={14} /> Hire
        </button>
        <div className="agents-head-stats">
          <div className="stat">
            <span className="label">Total</span>
            <span className="value">{fmtNum(stats.total)}</span>
          </div>
          <div className="stat">
            <span className="label">Avg success</span>
            <span className="value">{fmtPct(stats.avgSuccess)}</span>
          </div>
          <div className="stat">
            <span className="label">Monthly payroll</span>
            <span className="value">{fmtMoney(stats.monthlyPayroll)}</span>
          </div>
          <div className="stat">
            <span className="label">Spent this month</span>
            <span className="value">{fmtMoney(stats.spent)}</span>
          </div>
        </div>
      </div>

      <div className="agents-toolbar">
        <div className="seg" aria-label="Agent filters">
          {FILTERS.map((item) => (
            <button
              key={item.key}
              className={filter === item.key ? "on" : ""}
              onClick={() => setFilter(item.key)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <section className="panel agents-scoreboard">
        {visibleAgents.length > 0 ? (
          <div className="agents-table-wrap">
            <table className="table agents-table">
              <thead>
                <tr>
                  <th>{sortHeader("agent", "Agent")}</th>
                  <th>{sortHeader("status", "Status")}</th>
                  <th>{sortHeader("runtime", "Runtime")}</th>
                  <th>{sortHeader("heartbeat", "Heartbeat")}</th>
                  <th>{sortHeader("success", "Success")}</th>
                  <th>{sortHeader("tasks", "Tasks")}</th>
                  <th>{sortHeader("cost", "Cost/task")}</th>
                  <th>{sortHeader("budget", "Budget")}</th>
                </tr>
              </thead>
              <tbody>
                {visibleAgents.map((agent) => {
                  const budgetRatio = agent.monthlyBudget > 0 ? agent.spent / agent.monthlyBudget : 0;
                  return (
                    <tr className="clickable" key={agent.id} onClick={() => openDossier(agent)}>
                      <td>
                        <div className="row agents-agent-cell">
                          <Avatar agent={agent} />
                          <div className="grow">
                            <div className="agents-agent-name ellip">{agent.name}</div>
                            <div className="tiny muted ellip">{agent.title}</div>
                          </div>
                        </div>
                      </td>
                      <td><StatusBadge status={agent.status} /></td>
                      <td>
                        <span className="agents-runtime-chip mono">
                          {agent.runtime ?? "-"}
                          <span>{agent.model ?? "-"}</span>
                        </span>
                      </td>
                      <td className="mono tiny">{agent.heartbeat}</td>
                      <td>
                        <div className="agents-progress-cell">
                          <span className="mono">{fmtPct(agent.successRate)}</span>
                          <Progress value={agent.successRate} />
                        </div>
                      </td>
                      <td className="mono">{fmtNum(agent.tasksCompleted)}</td>
                      <td className="mono">
                        {agent.monthlyBudget > 0 ? fmtMoneyExact(costPerTask(agent)) : "-"}
                      </td>
                      <td>
                        {agent.monthlyBudget > 0 ? (
                          <div className="agents-budget-cell">
                            <Progress value={budgetRatio} />
                            <span className="mono tiny">
                              {fmtMoney(agent.spent)} / {fmtMoney(agent.monthlyBudget)}
                            </span>
                          </div>
                        ) : (
                          <span className="mono muted">-</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            icon={<Inbox size={22} />}
            title="No agents match this filter"
            hint="Switch filters to return to the full roster."
          />
        )}
      </section>

      {activeOpenAgent && (
        <AgentDrawer
          agent={activeOpenAgent}
          agents={agents}
          departments={departments}
          manager={activeOpenAgent.managerId ? agentName(state, activeOpenAgent.managerId) : "None"}
          tasks={openTasks}
          now={state.clock}
          onClose={closeDossier}
        />
      )}

      {hireOpen && (
        <HireAgentModal
          agents={agents}
          departments={departments}
          skillNames={skillNames}
          onClose={() => setHireOpen(false)}
          onHire={hireAgent}
        />
      )}
    </div>
  );
}
