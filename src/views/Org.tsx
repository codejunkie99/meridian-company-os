import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { ArrowRight, Check, Pause, Pencil, Play, UserPlus, X } from "lucide-react";
import type { Agent, AgentKind } from "../lib/types";
import { agentName, companyAgents, useStore } from "../lib/store";
import { fmtDate, fmtMoney, fmtMoneyExact, relTime } from "../lib/format";
import { Avatar, Badge, KV, Progress, StatusBadge } from "../components/primitives";
import { SKILLS } from "../lib/skills";
import "./org.css";

interface OrgNode {
  agent: Agent;
  children: OrgNode[];
}

const RUNTIMES = ["Kimi Code", "Claude Code", "Codex", "OpenClaw", "Cursor", "Bash", "HTTP"] as const;
const HEARTBEATS = ["every 5m", "every 10m", "every 15m", "every 20m", "every 30m", "every 1h", "on demand", "weekly"] as const;

function byName(a: Agent, b: Agent) {
  return a.name.localeCompare(b.name);
}

function buildOrgTree(agents: Agent[]): OrgNode[] {
  const ids = new Set(agents.map((agent) => agent.id));
  const children = new Map<string, Agent[]>();
  const roots: Agent[] = [];

  for (const agent of agents) {
    if (!agent.managerId || !ids.has(agent.managerId)) {
      roots.push(agent);
      continue;
    }
    const bucket = children.get(agent.managerId) ?? [];
    bucket.push(agent);
    children.set(agent.managerId, bucket);
  }

  const makeNode = (agent: Agent): OrgNode => ({
    agent,
    children: (children.get(agent.id) ?? [])
      .sort(byName)
      .map((child) => makeNode(child)),
  });

  return roots.sort(byName).map((agent) => makeNode(agent));
}

function AgentNode({
  node,
  onOpen,
}: {
  node: OrgNode;
  onOpen: (agent: Agent) => void;
}) {
  const budgetValue = node.agent.monthlyBudget > 0 ? node.agent.spent / node.agent.monthlyBudget : 0;

  return (
    <li>
      <button className="org-card" onClick={() => onOpen(node.agent)}>
        <div className="row">
          <Avatar agent={node.agent} />
          <div className="grow org-card-main">
            <div className="org-name ellip">{node.agent.name}</div>
            <div className="tiny muted ellip">{node.agent.title}</div>
          </div>
        </div>
        <div className="org-card-meta">
          <StatusBadge status={node.agent.status} />
          <span className="badge">{node.agent.kind === "ai" ? "AI" : "Human"}</span>
        </div>
        {node.agent.monthlyBudget > 0 && (
          <div className="org-mini-budget">
            <Progress value={budgetValue} />
            <span className="mono tiny muted">
              {fmtMoney(node.agent.spent)} / {fmtMoney(node.agent.monthlyBudget)}
            </span>
          </div>
        )}
      </button>

      {node.children.length > 0 && (
        <ul className="org-children">
          {node.children.map((child) => (
            <AgentNode key={child.agent.id} node={child} onOpen={onOpen} />
          ))}
        </ul>
      )}
    </li>
  );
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
      <form className="modal-panel org-hire-modal" onMouseDown={(event) => event.stopPropagation()} onSubmit={submit}>
        <div className="modal-head">
          <div>
            <h2>Hire</h2>
            <div className="tiny muted">Add a human operator or AI agent to the org.</div>
          </div>
          <button className="btn ghost sm" type="button" onClick={onClose} aria-label="Close">
            <X size={14} />
          </button>
        </div>

        <div className="org-form-grid">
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
          <input list="org-departments" value={department} onChange={(event) => setDepartment(event.target.value)} />
          <datalist id="org-departments">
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
          <div className="org-form-grid">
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

        <div className="org-form-grid">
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
          <div className="org-skill-picker">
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
    <form className="org-edit-form" onSubmit={submit}>
      <label className="field">
        <span>Title</span>
        <input value={title} onChange={(event) => setTitle(event.target.value)} required />
      </label>
      <div className="org-form-grid">
        <label className="field">
          <span>Department</span>
          <input list="org-edit-departments" value={department} onChange={(event) => setDepartment(event.target.value)} />
          <datalist id="org-edit-departments">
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
      <div className="org-form-grid">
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
        <div className="org-form-grid">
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
  now,
  onClose,
}: {
  agent: Agent;
  agents: Agent[];
  departments: string[];
  manager: string;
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

  const viewInAgents = () => {
    dispatch({ type: "navigate", view: "agents" });
    dispatch({ type: "selectAgent", id: agent.id });
    onClose();
  };

  return (
    <>
      <button className="drawer-scrim" aria-label="Close agent dossier" onClick={onClose} />
      <aside className="drawer" aria-label={`${agent.name} dossier`}>
        <header className="drawer-head">
          <Avatar agent={agent} size="lg" />
          <div className="grow">
            <div className="org-drawer-title">{agent.name}</div>
            <div className="tiny muted">{agent.title}</div>
            <div className="org-drawer-status">
              <StatusBadge status={agent.status} />
            </div>
          </div>
          <button className="btn ghost sm" onClick={onClose} aria-label="Close">
            <X size={14} />
          </button>
        </header>

        <div className="drawer-body">
          <div className="org-drawer-tools">
            <button className="btn ghost sm" type="button" onClick={() => setEditing((current) => !current)}>
              <Pencil size={13} /> Edit
            </button>
          </div>

          {editing && (
            <section className="org-dossier-section">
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

          <section className="org-dossier-section">
            <KV k="Runtime" v={<span className="mono">{agent.runtime ?? "-"}</span>} />
            <KV k="Model" v={<span className="mono">{agent.model ?? "-"}</span>} />
            <KV k="Heartbeat" v={<span className="mono">{agent.heartbeat}</span>} />
            <KV k="Department" v={agent.department} />
            <KV k="Manager" v={manager} />
            <KV k="Hired" v={<span className="mono">{fmtDate(new Date(agent.hiredAt).getTime())}</span>} />
          </section>

          <section className="org-dossier-section">
            <h3>Skills</h3>
            <div className="org-chip-row">
              {agent.skills.map((skill) => (
                <span className="badge" key={skill}>
                  {skill}
                </span>
              ))}
            </div>
          </section>

          <section className="org-dossier-section">
            <h3>Budget</h3>
            {agent.monthlyBudget > 0 ? (
              <div className="org-budget-stack">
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

          <section className="org-dossier-section">
            <h3>Recent activity</h3>
            <div className="org-activity-list">
              {recent.length > 0 ? (
                recent.map((event) => (
                  <div className="org-activity" key={event.id}>
                    <span className="mono tiny muted">{relTime(event.ts, now)}</span>
                    <span className="tiny">{event.message}</span>
                  </div>
                ))
              ) : (
                <div className="tiny muted">No recent activity for this agent.</div>
              )}
            </div>
          </section>

          <footer className="org-drawer-actions">
            {agent.kind === "ai" && (
              <>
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
              </>
            )}
            <span className="grow" />
            <button className="btn ghost" onClick={viewInAgents}>
              View in Agents <ArrowRight size={14} />
            </button>
          </footer>

          {agent.status !== "offline" && (
            <div className="org-terminate-zone">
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

export function OrgView() {
  const { state, dispatch } = useStore();
  const [openAgentId, setOpenAgentId] = useState<string | undefined>();
  const [hireOpen, setHireOpen] = useState(false);
  const agents = useMemo(
    () => companyAgents(state, state.activeCompanyId),
    [state.agents, state.activeCompanyId],
  );
  const trees = useMemo(() => buildOrgTree(agents), [agents]);
  const departments = useMemo(() => {
    const totals = new Map<string, { count: number; spend: number }>();
    for (const agent of agents) {
      const current = totals.get(agent.department) ?? { count: 0, spend: 0 };
      totals.set(agent.department, {
        count: current.count + 1,
        spend: current.spend + agent.spent,
      });
    }
    return [...totals.entries()]
      .map(([department, value]) => ({ department, ...value }))
      .sort((a, b) => a.department.localeCompare(b.department));
  }, [agents]);
  const departmentNames = useMemo(() => departments.map((dept) => dept.department), [departments]);
  const skillNames = useMemo(
    () => [...SKILLS, ...state.customSkills].map((skill) => skill.name).sort((a, b) => a.localeCompare(b)),
    [state.customSkills],
  );
  const aiCount = useMemo(() => agents.filter((agent) => agent.kind === "ai").length, [agents]);
  const humanCount = agents.length - aiCount;
  const openAgent = openAgentId ? state.agents[openAgentId] : undefined;
  const activeOpenAgent =
    openAgent && openAgent.companyId === state.activeCompanyId ? openAgent : undefined;

  useEffect(() => {
    if (state.selectedAgentId && agents.some((agent) => agent.id === state.selectedAgentId)) {
      setOpenAgentId(state.selectedAgentId);
    }
  }, [agents, state.selectedAgentId]);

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

  return (
    <div className="page org-page">
      <div className="page-head">
        <div>
          <h1>Org Chart</h1>
          <div className="sub">
            {agents.length} people and agents - {aiCount} AI, {humanCount} human
          </div>
        </div>
        <div className="spacer" />
        <button className="btn primary" type="button" onClick={() => setHireOpen(true)}>
          <UserPlus size={14} /> Hire
        </button>
        <div className="org-legend" aria-label="Status legend">
          <StatusBadge status="working" />
          <StatusBadge status="idle" />
          <StatusBadge status="paused" />
          <StatusBadge status="blocked" />
        </div>
      </div>

      <section className="org-dept-strip" aria-label="Department summary">
        {departments.map((dept) => (
          <div className="org-dept-chip" key={dept.department}>
            <span>{dept.department}</span>
            <span className="mono muted">{dept.count}</span>
            <span className="mono">{fmtMoney(dept.spend)}</span>
          </div>
        ))}
      </section>

      <section className="panel org-chart-panel" aria-label="Organization chart">
        <div className="org-chart-scroll">
          <ul className="org-tree">
            {trees.map((tree) => (
              <AgentNode key={tree.agent.id} node={tree} onOpen={openDossier} />
            ))}
          </ul>
        </div>
      </section>

      {activeOpenAgent && (
        <AgentDrawer
          agent={activeOpenAgent}
          agents={agents}
          departments={departmentNames}
          manager={activeOpenAgent.managerId ? agentName(state, activeOpenAgent.managerId) : "None"}
          now={state.clock}
          onClose={closeDossier}
        />
      )}

      {hireOpen && (
        <HireAgentModal
          agents={agents}
          departments={departmentNames}
          skillNames={skillNames}
          onClose={() => setHireOpen(false)}
          onHire={hireAgent}
        />
      )}
    </div>
  );
}
