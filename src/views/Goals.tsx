import { Check, ChevronDown, ChevronRight, Pencil, Plus, Target, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Avatar, Badge, Empty, Progress } from "../components/primitives";
import { fmtMoney, fmtNum, fmtPct } from "../lib/format";
import { companyAgents, companyGoals, companyTasks, useStore } from "../lib/store";
import type { Agent, Goal, GoalLevel, KeyResult, Task } from "../lib/types";
import "./goals.css";

function krProgress(kr: KeyResult): number {
  if (kr.target === 0) return 0;
  return Math.max(0, Math.min(1, kr.current / kr.target));
}

function goalProgress(goal: Goal): number {
  if (goal.krs.length === 0) return 0;
  return goal.krs.reduce((sum, kr) => sum + krProgress(kr), 0) / goal.krs.length;
}

function fmtKrValue(kr: KeyResult, value: number): string {
  if (kr.unit === "$") return fmtMoney(value);
  if (kr.unit === "%") return fmtPct(value, 1);
  const unit = kr.unit ? ` ${kr.unit}` : "";
  return `${fmtNum(value)}${unit}`;
}

function statusFor(progress: number): { label: string; tone: string } {
  if (progress >= 0.66) return { label: "On track", tone: "working" };
  if (progress >= 0.33) return { label: "At risk", tone: "awaiting" };
  return { label: "Behind", tone: "blocked" };
}

function lineageFor(goal: Goal | undefined, goalsById: Map<string, Goal>): Goal[] {
  const lineage: Goal[] = [];
  let cursor = goal;
  while (cursor) {
    lineage.unshift(cursor);
    cursor = cursor.parentId ? goalsById.get(cursor.parentId) : undefined;
  }
  return lineage;
}

function GoalKrLine({ kr }: { kr: KeyResult }) {
  return (
    <div className="goal-kr-line">
      <div className="tiny muted ellip">{kr.title}</div>
      <Progress value={krProgress(kr)} />
      <div className="mono tiny goal-kr-value">
        {fmtKrValue(kr, kr.current)} / {fmtKrValue(kr, kr.target)}
      </div>
    </div>
  );
}

function NewGoalModal({
  agents,
  companyGoalsList,
  mission,
  onClose,
  onCreate,
}: {
  agents: Agent[];
  companyGoalsList: Goal[];
  mission: Goal | undefined;
  onClose: () => void;
  onCreate: (goal: {
    title: string;
    level: Exclude<GoalLevel, "mission">;
    parentId?: string;
    ownerId: string;
    due: string;
  }) => void;
}) {
  const titleRef = useRef<HTMLInputElement | null>(null);
  const [title, setTitle] = useState("");
  const [level, setLevel] = useState<Exclude<GoalLevel, "mission">>("company");
  const [parentId, setParentId] = useState(companyGoalsList[0]?.id ?? "");
  const [ownerId, setOwnerId] = useState(agents[0]?.id ?? "");
  const [due, setDue] = useState("Q4 2026");

  useEffect(() => {
    titleRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (level === "team" && !companyGoalsList.some((goal) => goal.id === parentId)) {
      setParentId(companyGoalsList[0]?.id ?? "");
    }
  }, [companyGoalsList, level, parentId]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle || !ownerId) return;
    onCreate({
      title: trimmedTitle,
      level,
      parentId: level === "company" ? mission?.id : parentId || undefined,
      ownerId,
      due: due.trim() || "Q4 2026",
    });
  };

  return (
    <div className="modal-scrim" onMouseDown={onClose}>
      <form className="modal-panel goal-modal" onMouseDown={(event) => event.stopPropagation()} onSubmit={submit}>
        <div className="modal-head">
          <div>
            <h2>New goal</h2>
            <div className="tiny muted">Mission stays fixed; add company or team goals.</div>
          </div>
          <button className="btn ghost sm" type="button" onClick={onClose} aria-label="Close">
            <X size={14} />
          </button>
        </div>

        <label className="field">
          <span>Title</span>
          <input ref={titleRef} value={title} onChange={(event) => setTitle(event.target.value)} required />
        </label>

        <label className="field">
          <span>Level</span>
          <span className="seg">
            <button className={level === "company" ? "on" : ""} type="button" onClick={() => setLevel("company")}>
              Company
            </button>
            <button className={level === "team" ? "on" : ""} type="button" onClick={() => setLevel("team")}>
              Team
            </button>
          </span>
        </label>

        {level === "team" && (
          <label className="field">
            <span>Parent</span>
            <select value={parentId} onChange={(event) => setParentId(event.target.value)} required>
              {companyGoalsList.map((goal) => (
                <option key={goal.id} value={goal.id}>
                  {goal.title}
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="field">
          <span>Owner</span>
          <select value={ownerId} onChange={(event) => setOwnerId(event.target.value)} required>
            {agents.map((agent) => (
              <option key={agent.id} value={agent.id}>
                {agent.name}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Due</span>
          <input value={due} onChange={(event) => setDue(event.target.value)} />
        </label>

        <div className="modal-actions">
          <button className="btn ghost" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" type="submit" disabled={!title.trim() || !ownerId}>
            <Plus size={14} /> Create goal
          </button>
        </div>
      </form>
    </div>
  );
}

function GoalBasicsEditor({
  goal,
  agents,
  onCancel,
  onSave,
}: {
  goal: Goal;
  agents: Agent[];
  onCancel: () => void;
  onSave: (patch: { title: string; due: string; ownerId: string }) => void;
}) {
  const [title, setTitle] = useState(goal.title);
  const [due, setDue] = useState(goal.due);
  const [ownerId, setOwnerId] = useState(goal.ownerId);

  useEffect(() => {
    setTitle(goal.title);
    setDue(goal.due);
    setOwnerId(goal.ownerId);
  }, [goal.id, goal.title, goal.due, goal.ownerId]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle || !ownerId) return;
    onSave({ title: trimmedTitle, due: due.trim(), ownerId });
  };

  return (
    <form className="goal-edit-form" onSubmit={submit}>
      <label className="field">
        <span>Title</span>
        <input value={title} onChange={(event) => setTitle(event.target.value)} required />
      </label>
      <div className="goal-edit-grid">
        <label className="field">
          <span>Due</span>
          <input value={due} onChange={(event) => setDue(event.target.value)} />
        </label>
        <label className="field">
          <span>Owner</span>
          <select value={ownerId} onChange={(event) => setOwnerId(event.target.value)} required>
            {agents.map((agent) => (
              <option key={agent.id} value={agent.id}>
                {agent.name}
              </option>
            ))}
          </select>
        </label>
      </div>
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

function AddKrForm({
  onAdd,
}: {
  onAdd: (kr: { title: string; target: number; current: number; unit: string }) => void;
}) {
  const [title, setTitle] = useState("");
  const [target, setTarget] = useState("100");
  const [current, setCurrent] = useState("0");
  const [unit, setUnit] = useState("");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) return;
    onAdd({
      title: trimmedTitle,
      target: Number(target) || 0,
      current: Number(current) || 0,
      unit,
    });
    setTitle("");
    setTarget("100");
    setCurrent("0");
    setUnit("");
  };

  return (
    <form className="goal-kr-add" onSubmit={submit}>
      <input
        aria-label="Key result title"
        className="grow"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        placeholder="Add key result"
      />
      <input
        aria-label="Current value"
        className="goal-kr-num"
        type="number"
        value={current}
        onChange={(event) => setCurrent(event.target.value)}
      />
      <input
        aria-label="Target value"
        className="goal-kr-num"
        type="number"
        value={target}
        onChange={(event) => setTarget(event.target.value)}
      />
      <select aria-label="Unit" value={unit} onChange={(event) => setUnit(event.target.value)}>
        <option value="">#</option>
        <option value="$">$</option>
        <option value="%">%</option>
        <option value="users">users</option>
      </select>
      <button className="btn sm" type="submit" disabled={!title.trim()}>
        <Plus size={13} />
      </button>
    </form>
  );
}

function EditableKrLine({
  goalId,
  kr,
  onUpdate,
  onRemove,
}: {
  goalId: string;
  kr: KeyResult;
  onUpdate: (goalId: string, kr: KeyResult, current: number) => void;
  onRemove: (goalId: string, krId: string) => void;
}) {
  const [value, setValue] = useState(String(kr.current));

  useEffect(() => {
    setValue(String(kr.current));
  }, [kr.current]);

  const commit = () => {
    const next = Number(value);
    if (!Number.isFinite(next) || next === kr.current) return;
    onUpdate(goalId, kr, next);
  };

  return (
    <div className="goal-kr-edit-line">
      <div className="grow">
        <div className="tiny muted ellip">{kr.title}</div>
        <Progress value={krProgress(kr)} />
      </div>
      <input
        aria-label={`Current value for ${kr.title}`}
        className="goal-kr-current mono"
        type="number"
        value={value}
        onBlur={commit}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
      />
      <span className="mono tiny muted">/ {fmtKrValue(kr, kr.target)}</span>
      <button className="btn ghost sm goal-remove-kr" type="button" onClick={() => onRemove(goalId, kr.id)} aria-label="Remove key result">
        <X size={13} />
      </button>
    </div>
  );
}

function TaskChips({
  tasks,
  onOpenTask,
}: {
  tasks: Task[];
  onOpenTask: (taskId: string) => void;
}) {
  return (
    <div className="goal-linked row">
      <span className="muted tiny mono">{tasks.length} work</span>
      {tasks.slice(0, 4).map((task) => (
        <button
          className="badge mono goal-task-chip"
          key={task.id}
          onClick={(event) => {
            event.stopPropagation();
            onOpenTask(task.id);
          }}
          type="button"
        >
          {task.code}
        </button>
      ))}
    </div>
  );
}

function GoalRow({
  goal,
  owner,
  childrenGoals,
  tasks,
  expanded,
  selected,
  onToggle,
  onSelect,
  onOpenTask,
}: {
  goal: Goal;
  owner: Agent | undefined;
  childrenGoals: Goal[];
  tasks: Task[];
  expanded: boolean;
  selected: boolean;
  onToggle: () => void;
  onSelect: () => void;
  onOpenTask: (taskId: string) => void;
}) {
  const progress = goalProgress(goal);

  return (
    <div className={`goal-row-wrap ${goal.level}${selected ? " selected" : ""}`}>
      <div className="goal-row clickable" onClick={onSelect} role="button" tabIndex={0}>
        <span className="goal-expand-slot">
          {childrenGoals.length > 0 && (
            <button
              aria-label={expanded ? "Collapse goal" : "Expand goal"}
              className="btn ghost sm goal-expand"
              onClick={(event) => {
                event.stopPropagation();
                onToggle();
              }}
              type="button"
            >
              {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
          )}
        </span>
        <span className="goal-row-main">
          <span className="goal-row-title">{goal.title}</span>
          <span className="row goal-row-meta">
            {owner && <Avatar agent={owner} size="sm" />}
            <span className="muted tiny">{owner?.name ?? "Unowned"}</span>
            <span className="badge mono">{goal.due}</span>
          </span>
          <span className="goal-row-krs">
            {goal.krs.map((kr) => (
              <GoalKrLine key={kr.id} kr={kr} />
            ))}
          </span>
          <TaskChips tasks={tasks} onOpenTask={onOpenTask} />
        </span>
        <span className="mono goal-row-progress">{fmtPct(progress)}</span>
      </div>
    </div>
  );
}

export function GoalsView() {
  const { state, dispatch } = useStore();
  const goals = useMemo(
    () => companyGoals(state, state.activeCompanyId),
    [state.goals, state.activeCompanyId],
  );
  const agents = useMemo(
    () => companyAgents(state, state.activeCompanyId),
    [state.agents, state.activeCompanyId],
  );
  const tasks = useMemo(
    () => companyTasks(state, state.activeCompanyId),
    [state.tasks, state.activeCompanyId],
  );

  const agentsById = useMemo(() => new Map(agents.map((agent) => [agent.id, agent])), [agents]);
  const goalsById = useMemo(() => new Map(goals.map((goal) => [goal.id, goal])), [goals]);
  const tasksByGoal = useMemo(() => {
    const byGoal = new Map<string, Task[]>();
    for (const task of tasks) {
      if (!task.goalId) continue;
      const bucket = byGoal.get(task.goalId) ?? [];
      bucket.push(task);
      byGoal.set(task.goalId, bucket);
    }
    return byGoal;
  }, [tasks]);
  const childrenByGoal = useMemo(() => {
    const byParent = new Map<string, Goal[]>();
    for (const goal of goals) {
      if (!goal.parentId) continue;
      const bucket = byParent.get(goal.parentId) ?? [];
      bucket.push(goal);
      byParent.set(goal.parentId, bucket);
    }
    return byParent;
  }, [goals]);

  const mission = goals.find((goal) => goal.level === "mission");
  const companyGoalsList = goals.filter((goal) => goal.level === "company");
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(companyGoalsList.map((goal) => goal.id)));
  const [selectedGoalId, setSelectedGoalId] = useState<string | undefined>(
    companyGoalsList[0]?.id ?? mission?.id,
  );
  const [newGoalOpen, setNewGoalOpen] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | undefined>();
  const [deleteArmedGoalId, setDeleteArmedGoalId] = useState<string | undefined>();
  const deleteTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (selectedGoalId && goalsById.has(selectedGoalId)) return;
    setSelectedGoalId(companyGoalsList[0]?.id ?? mission?.id);
  }, [companyGoalsList, goalsById, mission, selectedGoalId]);

  useEffect(() => {
    setDeleteArmedGoalId(undefined);
    if (deleteTimerRef.current) window.clearTimeout(deleteTimerRef.current);
  }, [selectedGoalId]);

  useEffect(() => {
    return () => {
      if (deleteTimerRef.current) window.clearTimeout(deleteTimerRef.current);
    };
  }, []);

  const selectedGoal = selectedGoalId ? goalsById.get(selectedGoalId) : undefined;
  const selectedLineage = useMemo(() => lineageFor(selectedGoal, goalsById), [goalsById, selectedGoal]);
  const overallAlignment = companyGoalsList.length
    ? companyGoalsList.reduce((sum, goal) => sum + goalProgress(goal), 0) / companyGoalsList.length
    : 0;

  const openTask = (taskId: string) => {
    dispatch({ type: "navigate", view: "work" });
    dispatch({ type: "selectTask", id: taskId });
  };

  const toggleGoal = (goalId: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(goalId)) next.delete(goalId);
      else next.add(goalId);
      return next;
    });
  };

  const createGoal = (goal: {
    title: string;
    level: Exclude<GoalLevel, "mission">;
    parentId?: string;
    ownerId: string;
    due: string;
  }) => {
    dispatch({ type: "createGoal", ...goal });
    setNewGoalOpen(false);
  };

  const updateGoalBasics = (goalId: string, patch: { title: string; due: string; ownerId: string }) => {
    dispatch({ type: "updateGoal", id: goalId, patch });
    setEditingGoalId(undefined);
  };

  const addKr = (goalId: string, kr: { title: string; target: number; current: number; unit: string }) => {
    dispatch({ type: "upsertKR", goalId, kr });
  };

  const updateKrCurrent = (goalId: string, kr: KeyResult, current: number) => {
    dispatch({
      type: "upsertKR",
      goalId,
      kr: { id: kr.id, title: kr.title, current },
    });
  };

  const removeKr = (goalId: string, krId: string) => {
    dispatch({ type: "removeKR", goalId, krId });
  };

  const armDeleteGoal = (goalId: string) => {
    if (deleteArmedGoalId === goalId) {
      dispatch({ type: "deleteGoal", id: goalId });
      setSelectedGoalId(undefined);
      setEditingGoalId(undefined);
      setDeleteArmedGoalId(undefined);
      return;
    }
    setDeleteArmedGoalId(goalId);
    if (deleteTimerRef.current) window.clearTimeout(deleteTimerRef.current);
    deleteTimerRef.current = window.setTimeout(() => setDeleteArmedGoalId(undefined), 4000);
  };

  return (
    <div className="page goals-page">
      <header className="page-head">
        <div>
          <h1>Goals</h1>
          <div className="sub">Every task traces back to the mission.</div>
        </div>
        <span className="spacer" />
        <button className="btn primary" type="button" onClick={() => setNewGoalOpen(true)}>
          <Plus size={14} /> New goal
        </button>
        <div className="stat">
          <span className="label">Alignment</span>
          <span className="value">{fmtPct(overallAlignment)}</span>
        </div>
      </header>

      {mission ? (
        <section className="goals-mission-band" onClick={() => setSelectedGoalId(mission.id)}>
          <div className="tiny muted">MISSION</div>
          <div>{mission.title}</div>
        </section>
      ) : (
        <Empty icon={<Target size={18} />} title="No mission set" hint="Company goals will appear once a mission exists." />
      )}

      <div className="goals-layout">
        <section className="panel goals-tree-panel">
          <div className="panel-head">
            <h3>Alignment tree</h3>
            <span className="spacer" />
            <span className="muted tiny mono">{goals.length} goals</span>
          </div>
          <div className="panel-body flush">
            {companyGoalsList.length === 0 ? (
              <Empty icon={<Target size={18} />} title="No company goals" hint="Company-level goals will anchor the tree here." />
            ) : (
              <div className="goals-tree">
                {companyGoalsList.map((goal) => {
                  const childrenGoals = childrenByGoal.get(goal.id) ?? [];
                  const isExpanded = expanded.has(goal.id);
                  return (
                    <div className="goal-branch" key={goal.id}>
                      <GoalRow
                        childrenGoals={childrenGoals}
                        expanded={isExpanded}
                        goal={goal}
                        onOpenTask={openTask}
                        onSelect={() => setSelectedGoalId(goal.id)}
                        onToggle={() => toggleGoal(goal.id)}
                        owner={agentsById.get(goal.ownerId)}
                        selected={selectedGoalId === goal.id}
                        tasks={tasksByGoal.get(goal.id) ?? []}
                      />
                      {isExpanded && childrenGoals.length > 0 && (
                        <div className="goal-children">
                          {childrenGoals.map((child) => (
                            <GoalRow
                              childrenGoals={childrenByGoal.get(child.id) ?? []}
                              expanded={expanded.has(child.id)}
                              goal={child}
                              key={child.id}
                              onOpenTask={openTask}
                              onSelect={() => setSelectedGoalId(child.id)}
                              onToggle={() => toggleGoal(child.id)}
                              owner={agentsById.get(child.ownerId)}
                              selected={selectedGoalId === child.id}
                              tasks={tasksByGoal.get(child.id) ?? []}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <aside className="panel goals-detail-rail">
          <div className="panel-head">
            <h3>Why trace</h3>
            <span className="spacer" />
            {selectedGoal && (
              <button
                className="btn ghost sm"
                type="button"
                onClick={() => setEditingGoalId((current) => (current === selectedGoal.id ? undefined : selectedGoal.id))}
              >
                <Pencil size={13} /> Edit
              </button>
            )}
            {selectedGoal && (
              <button
                className={`btn ghost sm goal-delete${deleteArmedGoalId === selectedGoal.id ? " danger is-armed" : ""}`}
                type="button"
                aria-label={deleteArmedGoalId === selectedGoal.id ? "Confirm delete goal" : "Delete goal"}
                onClick={() => armDeleteGoal(selectedGoal.id)}
              >
                <Trash2 size={13} />
                {deleteArmedGoalId === selectedGoal.id && "Confirm delete"}
              </button>
            )}
            {selectedGoal && <Badge tone={statusFor(goalProgress(selectedGoal)).tone}>{statusFor(goalProgress(selectedGoal)).label}</Badge>}
          </div>
          <div className="panel-body">
            {!selectedGoal ? (
              <Empty icon={<Target size={18} />} title="Select a goal" hint="The lineage and linked work will appear here." />
            ) : (
              <div className="goals-detail">
                <div className="goals-breadcrumb">
                  {selectedLineage.map((goal, index) => (
                    <span key={goal.id}>
                      {index > 0 && <ChevronRight size={12} />}
                      <span>{goal.title}</span>
                    </span>
                  ))}
                </div>

                {editingGoalId === selectedGoal.id ? (
                  <GoalBasicsEditor
                    agents={agents}
                    goal={selectedGoal}
                    onCancel={() => setEditingGoalId(undefined)}
                    onSave={(patch) => updateGoalBasics(selectedGoal.id, patch)}
                  />
                ) : (
                  <div>
                    <div className="goals-detail-title">{selectedGoal.title}</div>
                    <div className="row goal-detail-owner">
                      {agentsById.get(selectedGoal.ownerId) && <Avatar agent={agentsById.get(selectedGoal.ownerId)!} size="sm" />}
                      <span className="muted tiny">{agentsById.get(selectedGoal.ownerId)?.name ?? "Unowned"}</span>
                      <span className="badge mono">{selectedGoal.due}</span>
                    </div>
                  </div>
                )}

                <div className="divider" />

                <section className="goal-detail-section">
                  <div className="tiny muted">Key results</div>
                  <AddKrForm onAdd={(kr) => addKr(selectedGoal.id, kr)} />
                  <div className="goal-detail-krs">
                    {selectedGoal.krs.length === 0 ? (
                      <div className="muted tiny">No key results attached.</div>
                    ) : (
                      selectedGoal.krs.map((kr) => (
                        <EditableKrLine
                          goalId={selectedGoal.id}
                          key={kr.id}
                          kr={kr}
                          onRemove={removeKr}
                          onUpdate={updateKrCurrent}
                        />
                      ))
                    )}
                  </div>
                </section>

                <section className="goal-detail-section">
                  <div className="tiny muted">Linked tasks</div>
                  <div className="goal-detail-tasks">
                    {(tasksByGoal.get(selectedGoal.id) ?? []).length === 0 ? (
                      <div className="muted tiny">No linked work yet.</div>
                    ) : (
                      (tasksByGoal.get(selectedGoal.id) ?? []).map((task) => (
                        <button className="goal-detail-task clickable" key={task.id} onClick={() => openTask(task.id)} type="button">
                          <span className="badge mono">{task.code}</span>
                          <span className="ellip">{task.title}</span>
                          <span className="mono muted tiny">{fmtPct(task.progress)}</span>
                        </button>
                      ))
                    )}
                  </div>
                </section>

                <div className="goal-status-line">
                  {statusFor(goalProgress(selectedGoal)).label}: aggregate key result progress is{" "}
                  <span className="mono">{fmtPct(goalProgress(selectedGoal))}</span>.
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      {newGoalOpen && (
        <NewGoalModal
          agents={agents}
          companyGoalsList={companyGoalsList}
          mission={mission}
          onClose={() => setNewGoalOpen(false)}
          onCreate={createGoal}
        />
      )}
    </div>
  );
}
