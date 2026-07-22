import {
  ArrowRight,
  LoaderCircle,
  Pencil,
  Play,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Dispatch, FormEvent } from "react";
import { Avatar, Badge, Empty, Progress } from "../components/primitives";
import { fmtClock, fmtMoney, fmtMoneyExact, fmtNum, fmtPct, relTime, uid } from "../lib/format";
import { budgetBlockReason, executeAgentRun, isRunApproved } from "../lib/runtime";
import { companyAgents, companyGoals, companyTasks, useStore } from "../lib/store";
import type { Action, Agent, Goal, Priority, State, Task, TaskStatus } from "../lib/types";
import "./work.css";

type WorkMode = "board" | "list";
type PriorityFilter = "all" | "critical" | "later";
type TaskPatch = Partial<Pick<Task, "title" | "description" | "priority" | "assigneeId" | "goalId" | "dueAt">>;

interface TaskDraft {
  title: string;
  description: string;
  assigneeId: string;
  priority: Priority;
  goalId: string;
}

const BOARD_STATUSES: TaskStatus[] = ["todo", "in_progress", "in_review", "blocked", "done"];
const ALL_STATUSES: TaskStatus[] = ["backlog", "todo", "in_progress", "in_review", "blocked", "done"];

const STATUS_LABEL: Record<TaskStatus, string> = {
  backlog: "Backlog",
  todo: "To do",
  in_progress: "In progress",
  in_review: "In review",
  blocked: "Blocked",
  done: "Done",
};

const STATUS_TONE: Record<TaskStatus, string> = {
  backlog: "done",
  todo: "",
  in_progress: "working",
  in_review: "review",
  blocked: "blocked",
  done: "done",
};

const PRIORITY_LABEL: Record<Priority, string> = {
  p0: "P0",
  p1: "P1",
  p2: "P2",
  p3: "P3",
};

const PRIORITIES: Priority[] = ["p0", "p1", "p2", "p3"];
const TRACE_LINES = [
  "kimi cli: invoking local runtime",
  "kimi cli: agent is working",
  "kimi cli: writing results",
];

function priorityMatches(priority: Priority, filter: PriorityFilter): boolean {
  if (filter === "all") return true;
  if (filter === "critical") return priority === "p0" || priority === "p1";
  return priority === "p2" || priority === "p3";
}

function goalLineage(goal: Goal | undefined, goalsById: Map<string, Goal>): Goal[] {
  const lineage: Goal[] = [];
  let cursor = goal;
  while (cursor) {
    lineage.unshift(cursor);
    cursor = cursor.parentId ? goalsById.get(cursor.parentId) : undefined;
  }
  return lineage;
}

function PriorityBadge({ priority }: { priority: Priority }) {
  return <span className={`work-priority ${priority}`}>{PRIORITY_LABEL[priority]}</span>;
}

function TaskStatusBadge({ status }: { status: TaskStatus }) {
  return <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>;
}

function dateInputValue(ts: number | undefined): string {
  return ts ? new Date(ts).toISOString().slice(0, 10) : "";
}

function PrioritySeg({
  value,
  onChange,
}: {
  value: Priority;
  onChange: (priority: Priority) => void;
}) {
  return (
    <div className="seg work-priority-seg">
      {PRIORITIES.map((priority) => (
        <button
          className={value === priority ? "on" : ""}
          key={priority}
          onClick={() => onChange(priority)}
          type="button"
        >
          {PRIORITY_LABEL[priority]}
        </button>
      ))}
    </div>
  );
}

function NewTaskModal({
  agents,
  goals,
  onClose,
  onCreate,
}: {
  agents: Agent[];
  goals: Goal[];
  onClose: () => void;
  onCreate: (draft: TaskDraft) => void;
}) {
  const defaultAssigneeId = agents.find((agent) => agent.kind === "ai")?.id ?? agents[0]?.id ?? "";
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [assigneeId, setAssigneeId] = useState(defaultAssigneeId);
  const [priority, setPriority] = useState<Priority>("p2");
  const [goalId, setGoalId] = useState("");
  const canSubmit = title.trim().length > 0;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    onCreate({
      title: title.trim(),
      description: description.trim(),
      assigneeId,
      priority,
      goalId,
    });
  };

  return (
    <div className="work-modal-scrim" onClick={onClose}>
      <form className="work-modal" onClick={(event) => event.stopPropagation()} onSubmit={submit}>
        <header className="work-modal-head">
          <div>
            <h2>New task</h2>
            <p>Assign concrete work to an operator or AI agent.</p>
          </div>
          <button aria-label="Close new task modal" className="btn ghost sm work-close" onClick={onClose} type="button">
            <X size={14} />
          </button>
        </header>

        <div className="work-form">
          <label className="work-field">
            <span>Title</span>
            <input
              autoFocus
              className="work-input"
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Name the outcome"
              required
              type="text"
              value={title}
            />
            <small>Required. Keep it action-oriented so the assignee can start immediately.</small>
          </label>

          <label className="work-field">
            <span>Description</span>
            <textarea
              className="work-input"
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Context, constraints, links, or acceptance criteria"
              rows={4}
              value={description}
            />
          </label>

          <div className="work-form-grid">
            <label className="work-field">
              <span>Assignee</span>
              <select className="work-input" onChange={(event) => setAssigneeId(event.target.value)} value={assigneeId}>
                {agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name} - {agent.kind === "ai" ? agent.runtime ?? "AI" : "Human"}
                  </option>
                ))}
              </select>
              <small>AI agents can run locally from the task drawer.</small>
            </label>

            <label className="work-field">
              <span>Goal</span>
              <select className="work-input" onChange={(event) => setGoalId(event.target.value)} value={goalId}>
                <option value="">None</option>
                {goals.map((goal) => (
                  <option key={goal.id} value={goal.id}>
                    {goal.title}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="work-field">
            <span>Priority</span>
            <PrioritySeg onChange={setPriority} value={priority} />
          </div>
        </div>

        <footer className="work-modal-foot">
          <button className="btn ghost" onClick={onClose} type="button">Cancel</button>
          <button className="btn primary" disabled={!canSubmit} type="submit">
            <Plus size={14} />
            Create task
          </button>
        </footer>
      </form>
    </div>
  );
}

function TaskCard({
  task,
  assignee,
  blocked,
  onOpen,
}: {
  task: Task;
  assignee: Agent | undefined;
  blocked?: boolean;
  onOpen: (taskId: string) => void;
}) {
  return (
    <button
      className={`work-card clickable${blocked ? " is-blocked" : ""}`}
      onClick={() => onOpen(task.id)}
      type="button"
    >
      <div className="mono tiny muted">{task.code}</div>
      <div className="work-card-title">{task.title}</div>
      <div className="work-card-foot">
        <PriorityBadge priority={task.priority} />
        {assignee && <Avatar agent={assignee} presence={false} size="sm" />}
        <span className="work-card-progress">
          <Progress value={task.progress} />
        </span>
        <span className="mono tiny muted">{fmtMoney(task.cost)}</span>
      </div>
    </button>
  );
}

function WorkBoard({
  columns,
  backlog,
  agentsById,
  backlogOpen,
  onToggleBacklog,
  onOpenTask,
}: {
  columns: Map<TaskStatus, Task[]>;
  backlog: Task[];
  agentsById: Map<string, Agent>;
  backlogOpen: boolean;
  onToggleBacklog: () => void;
  onOpenTask: (taskId: string) => void;
}) {
  const hasWork = backlog.length > 0 || BOARD_STATUSES.some((status) => (columns.get(status) ?? []).length > 0);

  if (!hasWork) {
    return <Empty icon={<Search size={18} />} title="No matching work" hint="Adjust filters or search to widen the board." />;
  }

  return (
    <div className="work-board-wrap">
      <section className="work-backlog">
        <button className="work-backlog-toggle clickable" onClick={onToggleBacklog} type="button">
          <span className="mono">Backlog ({backlog.length})</span>
          <span className="muted tiny">{backlogOpen ? "Collapse" : "Expand"}</span>
        </button>
        {backlogOpen && (
          <div className="work-backlog-list">
            {backlog.map((task) => (
              <TaskCard
                assignee={agentsById.get(task.assigneeId)}
                key={task.id}
                onOpen={onOpenTask}
                task={task}
              />
            ))}
          </div>
        )}
      </section>

      <div className="work-board">
        {BOARD_STATUSES.map((status) => {
          const tasks = columns.get(status) ?? [];
          return (
            <section className={`work-column ${status}`} key={status}>
              <header className="work-column-head">
                <span>{STATUS_LABEL[status]}</span>
                <span className="mono muted">{tasks.length}</span>
              </header>
              <div className="work-column-body">
                {tasks.length === 0 ? (
                  <div className="work-column-empty muted tiny">No tasks</div>
                ) : (
                  tasks.map((task) => (
                    <TaskCard
                      assignee={agentsById.get(task.assigneeId)}
                      blocked={status === "blocked"}
                      key={task.id}
                      onOpen={onOpenTask}
                      task={task}
                    />
                  ))
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function WorkList({
  tasks,
  agentsById,
  onOpenTask,
}: {
  tasks: Task[];
  agentsById: Map<string, Agent>;
  onOpenTask: (taskId: string) => void;
}) {
  if (tasks.length === 0) {
    return <Empty icon={<Search size={18} />} title="No matching work" hint="Adjust filters or search to widen the list." />;
  }

  return (
    <section className="panel">
      <div className="panel-body flush work-table-wrap">
        <table className="table work-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Title</th>
              <th>Assignee</th>
              <th>Priority</th>
              <th>Status</th>
              <th>Progress</th>
              <th>Cost</th>
              <th>Updated</th>
            </tr>
          </thead>
          <tbody>
            {tasks.map((task) => {
              const assignee = agentsById.get(task.assigneeId);
              return (
                <tr className="clickable" key={task.id} onClick={() => onOpenTask(task.id)}>
                  <td className="mono muted">{task.code}</td>
                  <td>
                    <span className="ellip work-table-title">{task.title}</span>
                  </td>
                  <td>{assignee ? <span className="row"><Avatar agent={assignee} size="sm" /> {assignee.name}</span> : "Unassigned"}</td>
                  <td><PriorityBadge priority={task.priority} /></td>
                  <td><TaskStatusBadge status={task.status} /></td>
                  <td>
                    <span className="work-list-progress">
                      <Progress value={task.progress} />
                      <span className="mono tiny muted">{fmtPct(task.progress)}</span>
                    </span>
                  </td>
                  <td className="mono">{fmtMoney(task.cost)}</td>
                  <td className="mono muted">{relTime(task.updatedAt)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function TaskDrawer({
  task,
  assignee,
  delegatedBy,
  goal,
  lineage,
  agents,
  goals,
  agentsById,
  state,
  dispatch,
  onClose,
  onMove,
  onUpdate,
  onDelete,
  onToast,
}: {
  task: Task;
  assignee: Agent | undefined;
  delegatedBy: Agent | undefined;
  goal: Goal | undefined;
  lineage: Goal[];
  agents: Agent[];
  goals: Goal[];
  agentsById: Map<string, Agent>;
  state: State;
  dispatch: Dispatch<Action>;
  onClose: () => void;
  onMove: (status: TaskStatus) => void;
  onUpdate: (patch: TaskPatch) => void;
  onDelete: () => void;
  onToast: (title: string, body: string | undefined, tone: "ok" | "warn" | "err") => void;
}) {
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(task.title);
  const [editDescription, setEditDescription] = useState(task.description);
  const [editPriority, setEditPriority] = useState<Priority>(task.priority);
  const [editAssigneeId, setEditAssigneeId] = useState(task.assigneeId);
  const [editGoalId, setEditGoalId] = useState(task.goalId ?? "");
  const [editDueDate, setEditDueDate] = useState(dateInputValue(task.dueAt));
  const [runtimeReady, setRuntimeReady] = useState<boolean | null>(null);
  const [agentBusy, setAgentBusy] = useState(false);
  const [traceIndex, setTraceIndex] = useState(0);
  const [deleteArmed, setDeleteArmed] = useState(false);
  const runControllerRef = useRef<AbortController | null>(null);
  const deleteTimerRef = useRef<number | undefined>(undefined);
  const mountedRef = useRef(true);

  useEffect(() => {
    setEditing(false);
    setEditTitle(task.title);
    setEditDescription(task.description);
    setEditPriority(task.priority);
    setEditAssigneeId(task.assigneeId);
    setEditGoalId(task.goalId ?? "");
    setEditDueDate(dateInputValue(task.dueAt));
    setDeleteArmed(false);
    if (deleteTimerRef.current) window.clearTimeout(deleteTimerRef.current);
  }, [task.id]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      runControllerRef.current?.abort();
      if (deleteTimerRef.current) window.clearTimeout(deleteTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setRuntimeReady(null);
    fetch("/local-runtime/status", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return { ready: false };
        return (await response.json()) as { ready?: boolean };
      })
      .then((data) => {
        if (!controller.signal.aborted) setRuntimeReady(data.ready === true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setRuntimeReady(false);
      });
    return () => controller.abort();
  }, [task.id]);

  useEffect(() => {
    if (!agentBusy) {
      setTraceIndex(0);
      return;
    }
    const id = window.setInterval(() => {
      setTraceIndex((index) => (index + 1) % TRACE_LINES.length);
    }, 1600);
    return () => window.clearInterval(id);
  }, [agentBusy]);

  const resetEditDraft = () => {
    setEditTitle(task.title);
    setEditDescription(task.description);
    setEditPriority(task.priority);
    setEditAssigneeId(task.assigneeId);
    setEditGoalId(task.goalId ?? "");
    setEditDueDate(dateInputValue(task.dueAt));
  };

  const saveEdit = () => {
    const patch: TaskPatch = {};
    const nextTitle = editTitle.trim();
    const nextDescription = editDescription.trim();
    const nextGoalId = editGoalId || undefined;
    const nextDueAt = editDueDate ? new Date(editDueDate).getTime() : undefined;
    if (!nextTitle) return;
    if (nextTitle !== task.title) patch.title = nextTitle;
    if (nextDescription !== task.description) patch.description = nextDescription;
    if (editPriority !== task.priority) patch.priority = editPriority;
    if (editAssigneeId !== task.assigneeId) patch.assigneeId = editAssigneeId;
    if (nextGoalId !== task.goalId) patch.goalId = nextGoalId;
    if (nextDueAt !== task.dueAt) patch.dueAt = nextDueAt;
    if (Object.keys(patch).length > 0) onUpdate(patch);
    setEditing(false);
  };

  const runAgent = async () => {
    if (!assignee || assignee.kind !== "ai" || agentBusy) return;
    const needsApproval = budgetBlockReason(assignee) !== null && !isRunApproved(state, assignee.id, task.id);
    if (runtimeReady !== true && !needsApproval) return;
    const controller = new AbortController();
    runControllerRef.current = controller;
    setAgentBusy(true);
    setTraceIndex(0);
    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 240_000);

    try {
      const outcome = await executeAgentRun(state, dispatch, task, assignee, "manual", controller.signal);
      if (outcome.kind === "needs_approval") {
        onToast("Approval needed - check the Approvals queue", undefined, "warn");
        return;
      }
      if (outcome.kind === "busy") {
        onToast("Runtime busy", "Runtime busy - another agent run is in flight", "warn");
        return;
      }
      if (outcome.kind === "error") {
        throw new Error(outcome.message);
      }
    } catch (error) {
      if (controller.signal.aborted && !timedOut) return;
      const body = timedOut ? "Local runtime timed out after 240s." : error instanceof Error ? error.message : "Unknown runtime error";
      onToast("Agent run failed", body, "err");
    } finally {
      window.clearTimeout(timeoutId);
      if (runControllerRef.current === controller) runControllerRef.current = null;
      if (mountedRef.current) setAgentBusy(false);
    }
  };

  const approvalNeeded =
    assignee?.kind === "ai" &&
    budgetBlockReason(assignee) !== null &&
    !isRunApproved(state, assignee.id, task.id);
  const runDisabledReason = !assignee
    ? "Assign an AI agent before running"
    : assignee.kind !== "ai"
      ? "Run agent requires an AI assignee"
      : runtimeReady === false && !approvalNeeded
        ? "Local runtime unavailable"
        : runtimeReady === null && !approvalNeeded
          ? "Checking local runtime"
          : undefined;
  const runDisabled = agentBusy || runDisabledReason !== undefined;
  const liveTrace = TRACE_LINES[traceIndex];
  const toggleEdit = () => {
    if (!editing) resetEditDraft();
    setEditing((value) => !value);
  };
  const cancelEdit = () => {
    resetEditDraft();
    setEditing(false);
  };
  const armDelete = () => {
    if (deleteArmed) {
      onDelete();
      onClose();
      return;
    }
    setDeleteArmed(true);
    if (deleteTimerRef.current) window.clearTimeout(deleteTimerRef.current);
    deleteTimerRef.current = window.setTimeout(() => setDeleteArmed(false), 4000);
  };

  return (
    <>
      <div className="drawer-scrim" onClick={onClose} />
      <aside className="drawer work-drawer">
        <header className="drawer-head">
          <div className="grow">
            <div className="mono muted tiny">{task.code}</div>
            <div className="work-drawer-title">{task.title}</div>
            <div className="row work-drawer-badges">
              <TaskStatusBadge status={task.status} />
              <PriorityBadge priority={task.priority} />
            </div>
          </div>
          <div className="work-drawer-actions">
            <button
              className={`btn work-run-agent${approvalNeeded ? " needs-approval" : ""}`}
              disabled={runDisabled}
              onClick={runAgent}
              title={approvalNeeded ? budgetBlockReason(assignee) ?? undefined : runDisabledReason}
              type="button"
            >
              {agentBusy ? (
                <LoaderCircle className="work-spin" size={14} />
              ) : approvalNeeded ? (
                <ShieldAlert size={14} />
              ) : (
                <Play size={14} />
              )}
              {agentBusy ? "Working..." : approvalNeeded ? "Needs approval" : "Run agent"}
            </button>
            <button className="btn sm ghost" onClick={toggleEdit} type="button">
              <Pencil size={13} />
              Edit
            </button>
            <button
              className={`btn sm ghost work-delete-task${deleteArmed ? " danger is-armed" : ""}`}
              aria-label={deleteArmed ? "Confirm delete task" : "Delete task"}
              onClick={armDelete}
              type="button"
            >
              <Trash2 size={13} />
              {deleteArmed && "Confirm delete"}
            </button>
            <button aria-label="Close task drawer" className="btn ghost sm work-close" onClick={onClose} type="button">
              <X size={14} />
            </button>
          </div>
        </header>

        <div className="drawer-body work-drawer-body">
          {editing ? (
            <section className="work-edit-panel">
              <label className="work-field">
                <span>Title</span>
                <input className="work-input" onChange={(event) => setEditTitle(event.target.value)} value={editTitle} />
              </label>
              <label className="work-field">
                <span>Description</span>
                <textarea
                  className="work-input"
                  onChange={(event) => setEditDescription(event.target.value)}
                  rows={5}
                  value={editDescription}
                />
              </label>
              <div className="work-form-grid">
                <label className="work-field">
                  <span>Assignee</span>
                  <select className="work-input" onChange={(event) => setEditAssigneeId(event.target.value)} value={editAssigneeId}>
                    {agents.map((agent) => (
                      <option key={agent.id} value={agent.id}>
                        {agent.name} - {agent.kind === "ai" ? agent.runtime ?? "AI" : "Human"}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="work-field">
                  <span>Goal</span>
                  <select className="work-input" onChange={(event) => setEditGoalId(event.target.value)} value={editGoalId}>
                    <option value="">None</option>
                    {goals.map((item) => (
                      <option key={item.id} value={item.id}>{item.title}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="work-form-grid">
                <div className="work-field">
                  <span>Priority</span>
                  <PrioritySeg onChange={setEditPriority} value={editPriority} />
                </div>
                <label className="work-field">
                  <span>Due date</span>
                  <input className="work-input" onChange={(event) => setEditDueDate(event.target.value)} type="date" value={editDueDate} />
                </label>
              </div>
              <div className="work-edit-actions">
                <button className="btn ghost" onClick={cancelEdit} type="button">Cancel</button>
                <button className="btn primary" disabled={editTitle.trim().length === 0} onClick={saveEdit} type="button">Save</button>
              </div>
            </section>
          ) : (
            <>
              <section className="work-drawer-section">
                <h3>Description</h3>
                {task.description ? <p>{task.description}</p> : <div className="empty-inline">No description yet</div>}
              </section>

              <section className="work-drawer-section">
                <h3>Alignment</h3>
                {goal ? (
                  <div className="work-alignment">
                    <div>{goal.title}</div>
                    <div className="work-breadcrumb">
                      {lineage.map((item, index) => (
                        <span key={item.id}>
                          {index > 0 && <ArrowRight size={12} />}
                          <span>{item.title}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="muted">Unlinked</div>
                )}
              </section>

              <section className="work-drawer-section">
                <h3>Delegation</h3>
                <div className="work-delegation">
                  {delegatedBy ? (
                    <>
                      <span className="row">
                        <Avatar agent={delegatedBy} size="sm" />
                        {delegatedBy.name}
                      </span>
                      <ArrowRight size={14} />
                    </>
                  ) : (
                    <>
                      <span className="muted">Direct assignment</span>
                      <ArrowRight size={14} />
                    </>
                  )}
                  <span className="row">
                    {assignee && <Avatar agent={assignee} size="sm" />}
                    {assignee?.name ?? "Unassigned"}
                  </span>
                </div>
              </section>
            </>
          )}

          <section className="work-stats-row">
            <div className="stat">
              <span className="label">Cost</span>
              <span className="value">{fmtMoneyExact(task.cost)}</span>
            </div>
            <div className="stat">
              <span className="label">Tokens</span>
              <span className="value">{fmtNum(task.tokens)}</span>
            </div>
            <div className="stat">
              <span className="label">Progress</span>
              <span className="value">{fmtPct(task.progress)}</span>
            </div>
          </section>

          {agentBusy && <div className="work-live-trace mono tiny">{liveTrace}</div>}

          <section className="work-drawer-section">
            <h3>Status</h3>
            <div className="seg work-status-move">
              {ALL_STATUSES.map((status) => (
                <button className={task.status === status ? "on" : ""} key={status} onClick={() => onMove(status)} type="button">
                  {STATUS_LABEL[status]}
                </button>
              ))}
            </div>
          </section>

          <section className="work-drawer-section">
            <h3>Thread</h3>
            {task.thread.length === 0 ? (
              <div className="empty-inline">No thread messages yet</div>
            ) : (
              <div className="work-thread">
                {task.thread.map((msg) => {
                  const author = agentsById.get(msg.authorId);
                  return (
                    <div className="work-thread-msg" key={msg.id}>
                      {author ? <Avatar agent={author} size="sm" /> : <span className="work-you-avatar">YO</span>}
                      <div className="grow">
                        <div className="row work-thread-meta">
                          <span>{msg.authorId === "you" ? "You" : author?.name ?? "System"}</span>
                          <span className="mono muted tiny">{relTime(msg.ts)}</span>
                        </div>
                        <div className="muted">{msg.body}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="work-drawer-section">
            <h3>Tool trace</h3>
            {task.toolCalls.length === 0 ? (
              <div className="empty-inline">No tool calls yet</div>
            ) : (
              <div className="work-tools">
                {task.toolCalls.map((tool) => (
                  <div className="work-tool" key={tool.id}>
                    <span className={`work-tool-dot ${tool.ok ? "ok" : "fail"}`} />
                    <span className="mono muted tiny">{fmtClock(tool.ts)}</span>
                    <span className="badge mono">{tool.tool}</span>
                    <span className="mono tiny muted ellip">{tool.summary}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </aside>
    </>
  );
}

export function WorkView() {
  const { state, dispatch } = useStore();
  const [mode, setMode] = useState<WorkMode>("board");
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>("all");
  const [assigneeFilter, setAssigneeFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [backlogOpen, setBacklogOpen] = useState(false);
  const [drawerTaskId, setDrawerTaskId] = useState<string | undefined>(state.selectedTaskId);
  const [newTaskOpen, setNewTaskOpen] = useState(false);

  const agents = useMemo(
    () => companyAgents(state, state.activeCompanyId),
    [state.agents, state.activeCompanyId],
  );
  const tasks = useMemo(
    () => companyTasks(state, state.activeCompanyId),
    [state.tasks, state.activeCompanyId],
  );
  const goals = useMemo(
    () => companyGoals(state, state.activeCompanyId),
    [state.goals, state.activeCompanyId],
  );

  const agentsById = useMemo(() => new Map(agents.map((agent) => [agent.id, agent])), [agents]);
  const goalsById = useMemo(() => new Map(goals.map((goal) => [goal.id, goal])), [goals]);

  useEffect(() => {
    if (state.selectedTaskId) setDrawerTaskId(state.selectedTaskId);
  }, [state.selectedTaskId]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((task) => {
      if (!priorityMatches(task.priority, priorityFilter)) return false;
      if (assigneeFilter !== "all" && task.assigneeId !== assigneeFilter) return false;
      if (!q) return true;
      const assignee = agentsById.get(task.assigneeId);
      return [task.code, task.title, task.description, assignee?.name ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [agentsById, assigneeFilter, priorityFilter, search, tasks]);

  const boardData = useMemo(() => {
    const columns = new Map<TaskStatus, Task[]>();
    for (const status of BOARD_STATUSES) columns.set(status, []);
    const backlog: Task[] = [];
    for (const task of filteredTasks) {
      if (task.status === "backlog") backlog.push(task);
      else columns.get(task.status)?.push(task);
    }
    return { columns, backlog };
  }, [filteredTasks]);

  const listTasks = useMemo(
    () => filteredTasks.filter((task) => task.status !== "backlog"),
    [filteredTasks],
  );

  const open = tasks.filter((task) => task.status !== "done" && task.status !== "backlog").length;
  const blocked = tasks.filter((task) => task.status === "blocked").length;
  const inReview = tasks.filter((task) => task.status === "in_review").length;

  const drawerTask = drawerTaskId ? state.tasks[drawerTaskId] : undefined;
  const drawerAssignee = drawerTask ? agentsById.get(drawerTask.assigneeId) : undefined;
  const drawerDelegatedBy = drawerTask?.delegatedBy ? agentsById.get(drawerTask.delegatedBy) : undefined;
  const drawerGoal = drawerTask?.goalId ? goalsById.get(drawerTask.goalId) : undefined;
  const drawerLineage = useMemo(() => goalLineage(drawerGoal, goalsById), [drawerGoal, goalsById]);

  const openTask = (taskId: string) => {
    setDrawerTaskId(taskId);
    dispatch({ type: "selectTask", id: taskId });
  };

  const closeDrawer = () => {
    setDrawerTaskId(undefined);
    dispatch({ type: "selectTask", id: undefined });
  };

  const createTask = (draft: TaskDraft) => {
    const id = uid("task");
    dispatch({
      type: "createTask",
      id,
      title: draft.title,
      description: draft.description,
      assigneeId: draft.assigneeId || undefined,
      priority: draft.priority,
      goalId: draft.goalId || undefined,
    });
    setNewTaskOpen(false);
    setDrawerTaskId(id);
    dispatch({ type: "selectTask", id });
  };

  return (
    <div className="page work-page">
      <header className="page-head work-head">
        <div>
          <h1>Work</h1>
          <div className="sub">
            {open} open - {blocked} blocked - {inReview} awaiting review
          </div>
        </div>
        <span className="spacer" />
        <div className="work-toolbar">
          <button className="btn primary" onClick={() => setNewTaskOpen(true)} type="button">
            <Plus size={14} />
            New task
          </button>
          <div className="seg">
            <button className={mode === "board" ? "on" : ""} onClick={() => setMode("board")} type="button">Board</button>
            <button className={mode === "list" ? "on" : ""} onClick={() => setMode("list")} type="button">List</button>
          </div>
          <div className="seg">
            <button className={priorityFilter === "all" ? "on" : ""} onClick={() => setPriorityFilter("all")} type="button">All</button>
            <button className={priorityFilter === "critical" ? "on" : ""} onClick={() => setPriorityFilter("critical")} type="button">P0-P1</button>
            <button className={priorityFilter === "later" ? "on" : ""} onClick={() => setPriorityFilter("later")} type="button">P2+</button>
          </div>
          <select aria-label="Filter by assignee" onChange={(event) => setAssigneeFilter(event.target.value)} value={assigneeFilter}>
            <option value="all">All assignees</option>
            {agents.map((agent) => (
              <option key={agent.id} value={agent.id}>{agent.name}</option>
            ))}
          </select>
          <label className="work-search">
            <Search size={14} />
            <input
              aria-label="Search work"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search"
              type="search"
              value={search}
            />
          </label>
        </div>
      </header>

      {mode === "board" ? (
        <WorkBoard
          agentsById={agentsById}
          backlog={boardData.backlog}
          backlogOpen={backlogOpen}
          columns={boardData.columns}
          onOpenTask={openTask}
          onToggleBacklog={() => setBacklogOpen((value) => !value)}
        />
      ) : (
        <WorkList agentsById={agentsById} onOpenTask={openTask} tasks={listTasks} />
      )}

      {newTaskOpen && (
        <NewTaskModal
          agents={agents}
          goals={goals}
          onClose={() => setNewTaskOpen(false)}
          onCreate={createTask}
        />
      )}

      {drawerTask && (
        <TaskDrawer
          agents={agents}
          agentsById={agentsById}
          assignee={drawerAssignee}
          delegatedBy={drawerDelegatedBy}
          goal={drawerGoal}
          goals={goals}
          lineage={drawerLineage}
          onClose={closeDrawer}
          onDelete={() => dispatch({ type: "deleteTask", id: drawerTask.id })}
          onMove={(status) => dispatch({ type: "moveTask", id: drawerTask.id, status })}
          onToast={(title, body, tone) =>
            dispatch({ type: "addToast", toast: { id: uid("toast"), title, body, tone } })}
          onUpdate={(patch) => dispatch({ type: "updateTask", id: drawerTask.id, patch })}
          state={state}
          dispatch={dispatch}
          task={drawerTask}
        />
      )}
    </div>
  );
}
