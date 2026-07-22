// External store + reducer + the live simulation engine that makes the
// company feel alive: heartbeats fire, tasks advance, tokens burn, and
// the audit log grows while you watch.

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useReducer,
} from "react";
import type {
  Action,
  ActivityEvent,
  Agent,
  Approval,
  Company,
  LedgerEntry,
  PersistedSnapshot,
  RunRecord,
  State,
  Task,
} from "./types";
import { seedState } from "./seed";
import { uid } from "./format";
import { executeAgentRun, budgetBlockReason, hasPendingRunApproval, isRunApproved } from "./runtime";

const AVATAR_COLORS = [
  "teal", "amber", "blue", "violet", "green", "orange", "pink",
  "lime", "cyan", "stone", "indigo", "yellow", "sky", "rose",
];

function persistable(s: State): PersistedSnapshot {
  return {
    companies: s.companies,
    agents: s.agents,
    goals: s.goals,
    tasks: s.tasks,
    approvals: s.approvals,
    runs: s.runs,
    activity: s.activity,
    customSkills: s.customSkills,
    activeCompanyId: s.activeCompanyId,
    autopilot: s.autopilot,
  };
}

function logEvent(s: State, ev: Omit<ActivityEvent, "id" | "ts">): ActivityEvent[] {
  return [{ ...ev, id: uid("ev"), ts: Date.now() }, ...s.activity].slice(0, 400);
}

const KIMI_STORAGE_KEY = "meridian.kimiConnection";

function loadKimiConnection(): State["kimi"] {
  try {
    const raw = window.localStorage.getItem(KIMI_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.status === "connected") return { ...parsed, deviceCode: undefined };
    }
  } catch {
    // corrupted storage -> fall through to disconnected
  }
  return { status: "disconnected" };
}

function initState(): State {
  return { ...seedState(), kimi: loadKimiConnection() };
}

// ---- simulation ------------------------------------------------------------

const HEARTBEAT_LINES = [
  "Heartbeat: picked up queued work",
  "Heartbeat: reviewed thread, continuing",
  "Heartbeat: checkpointed progress to memory",
  "Heartbeat: no new instructions, resuming current task",
  "Heartbeat: synced context from goal tree",
];

const TOOL_LINES = [
  "shell: pnpm test --filter affected (green)",
  "file_write: updated implementation module",
  "web_search: gathered 4 references for context",
  "shell: ran linter, 0 violations",
  "memory: wrote checkpoint note",
];

function pick<T>(arr: T[], n: number): T {
  return arr[Math.abs(n) % arr.length];
}

function simulate(s: State): State {
  const companyId = s.activeCompanyId;
  const agents = Object.values(s.agents).filter(
    (x) => x.companyId === companyId && x.kind === "ai" && x.status === "working",
  );
  if (agents.length === 0) return { ...s, clock: Date.now() };

  const tickN = Math.floor(Date.now() / 1000);
  const actor = pick(agents, tickN);
  const now = Date.now();

  const next: State = {
    ...s,
    clock: now,
    agents: { ...s.agents },
    tasks: { ...s.tasks },
    activity: [...s.activity],
    companies: { ...s.companies },
  };

  // 1. The actor fires a heartbeat and accrues a small spend.
  const spend = +(0.4 + (tickN % 13) * 0.22).toFixed(2);
  const tokens = 40_000 + (tickN % 29) * 11_000;
  next.agents[actor.id] = {
    ...actor,
    spent: +(actor.spent + spend).toFixed(2),
    lastHeartbeat: now,
  };

  // 2. Advance one of the actor's in-progress tasks, if any.
  const open = Object.values(s.tasks).filter(
    (t) => t.companyId === companyId && t.assigneeId === actor.id && t.status === "in_progress",
  );
  let taskEvent: ActivityEvent | null = null;
  if (open.length > 0) {
    const task = pick(open, tickN >> 2);
    const bump = 0.03 + ((tickN % 7) * 0.01);
    const progress = Math.min(1, +(task.progress + bump).toFixed(2));
    const done = progress >= 1;
    const updated: Task = {
      ...task,
      progress,
      cost: +(task.cost + spend).toFixed(2),
      tokens: task.tokens + tokens,
      updatedAt: now,
      status: done ? "in_review" : task.status,
      toolCalls:
        tickN % 3 === 0
          ? [...task.toolCalls, { id: uid("tc"), ts: now, tool: "shell", summary: pick(TOOL_LINES, tickN), ok: true }]
          : task.toolCalls,
    };
    next.tasks[task.id] = updated;
    taskEvent = {
      id: uid("ev"),
      companyId,
      ts: now,
      actorId: actor.id,
      kind: "task",
      message: done
        ? `Completed ${task.code} and handed it to review`
        : `Advanced ${task.code} to ${Math.round(progress * 100)}%`,
      taskId: task.id,
    };
  }

  // 3. Append activity: task event, plus a heartbeat line most ticks.
  if (taskEvent) next.activity.unshift(taskEvent);
  if (tickN % 2 === 0) {
    next.activity.unshift({
      id: uid("ev"),
      companyId,
      ts: now,
      actorId: actor.id,
      kind: "heartbeat",
      message: pick(HEARTBEAT_LINES, tickN),
    });
  }
  next.activity = next.activity.slice(0, 400);

  // 4. Ledger entry + department budget accrual.
  const company = next.companies[companyId];
  const ledgerEntry = {
    id: uid("led"),
    ts: now,
    agentId: actor.id,
    tokens,
    cost: spend,
    model: actor.model ?? "scripts",
  };
  const budgets = company.budgets.map((b) =>
    b.department === actor.department ? { ...b, spent: +(b.spent + spend).toFixed(2) } : b,
  );
  next.companies[companyId] = {
    ...company,
    budgets,
    ledger: [...company.ledger.slice(-800), ledgerEntry],
  };

  return next;
}

// ---- reducer ---------------------------------------------------------------

function pushToast(s: State, title: string, body: string | undefined, tone: "ok" | "warn" | "err"): State {
  return { ...s, toasts: [...s.toasts.slice(-3), { id: uid("toast"), title, body, tone }] };
}

function reducer(s: State, action: Action): State {
  switch (action.type) {
    case "hydrate":
      // Older snapshots may predate runs/autopilot; default them.
      return {
        ...s,
        ...action.snapshot,
        runs: action.snapshot.runs ?? {},
        autopilot: action.snapshot.autopilot ?? false,
        hydrated: true,
      };
    case "navigate":
      return { ...s, view: action.view, selectedAgentId: undefined, selectedTaskId: undefined };
    case "setCompany":
      return { ...s, activeCompanyId: action.id, view: "command", selectedAgentId: undefined, selectedTaskId: undefined };
    case "selectAgent":
      return { ...s, selectedAgentId: action.id };
    case "selectTask":
      return { ...s, selectedTaskId: action.id };
    case "palette":
      return { ...s, paletteOpen: action.open };
    case "toggleSim":
      return { ...s, simRunning: !s.simRunning };
    case "tick":
      return s.simRunning ? simulate(s) : { ...s, clock: Date.now() };
    case "decideApproval": {
      const ap = s.approvals[action.id];
      if (!ap || ap.status !== "pending") return s;
      const decided = {
        ...ap,
        status: (action.approve ? "approved" : "rejected") as Approval["status"],
        decidedAt: Date.now(),
        decidedBy: "You",
      };
      const ev: ActivityEvent = {
        id: uid("ev"),
        companyId: ap.companyId,
        ts: Date.now(),
        actorId: "you",
        kind: "approval",
        message: `${action.approve ? "Approved" : "Rejected"}: ${ap.title}`,
        amount: ap.amount,
      };
      const withDecision = {
        ...s,
        approvals: { ...s.approvals, [ap.id]: decided },
        activity: [ev, ...s.activity],
      };
      return pushToast(
        withDecision,
        action.approve ? "Approved" : "Rejected",
        ap.title,
        action.approve ? "ok" : "warn",
      );
    }
    case "pauseAgent": {
      const ag = s.agents[action.id];
      if (!ag) return s;
      return pushToast(
        { ...s, agents: { ...s.agents, [action.id]: { ...ag, status: "paused" } } },
        "Agent paused",
        `${ag.name} will finish nothing further until resumed.`,
        "warn",
      );
    }
    case "resumeAgent": {
      const ag = s.agents[action.id];
      if (!ag) return s;
      return pushToast(
        { ...s, agents: { ...s.agents, [action.id]: { ...ag, status: "working" } } },
        "Agent resumed",
        `${ag.name} is back on heartbeat schedule.`,
        "ok",
      );
    }
    case "moveTask": {
      const task = s.tasks[action.id];
      if (!task) return s;
      return {
        ...s,
        tasks: {
          ...s.tasks,
          [action.id]: { ...task, status: action.status, updatedAt: Date.now() },
        },
      };
    }
    case "createTask": {
      const companyId = s.activeCompanyId;
      const existing = Object.values(s.tasks)
        .filter((t) => t.companyId === companyId)
        .map((t) => parseInt(t.code.split("-")[1] ?? "0", 10));
      const nextCode = Math.max(...existing, 1040) + 1;
      const assigneeId = action.assigneeId ?? "anaya";
      const id = action.id ?? uid("task");
      const now = Date.now();
      const task: Task = {
        id,
        companyId,
        code: `HAL-${nextCode}`,
        title: action.title,
        description: action.description ?? "",
        status: "todo",
        priority: action.priority ?? "p2",
        assigneeId,
        goalId: action.goalId,
        delegatedBy: action.by && action.by !== "you" ? action.by : undefined,
        createdAt: now,
        updatedAt: now,
        cost: 0,
        tokens: 0,
        progress: 0,
        thread: [
          {
            id: uid("m"),
            authorId: action.by ?? "you",
            ts: now,
            body: `Task created via Kimi Space. Assigned to ${agentName(s, assigneeId)}.`,
          },
        ],
        toolCalls: [],
      };
      const ev: ActivityEvent = {
        id: uid("ev"),
        companyId,
        ts: now,
        actorId: action.by ?? "you",
        kind: "task",
        message: `Created ${task.code}: ${task.title}`,
        taskId: id,
      };
      return pushToast(
        {
          ...s,
          tasks: { ...s.tasks, [id]: task },
          activity: [ev, ...s.activity],
        },
        "Task created",
        `${task.code} - ${task.title}`,
        "ok",
      );
    }
    case "assignTask": {
      const task = s.tasks[action.id];
      if (!task) return s;
      const ev: ActivityEvent = {
        id: uid("ev"),
        companyId: task.companyId,
        ts: Date.now(),
        actorId: "you",
        kind: "delegation",
        message: `Reassigned ${task.code} to ${agentName(s, action.assigneeId)}`,
        taskId: task.id,
      };
      return pushToast(
        {
          ...s,
          tasks: {
            ...s.tasks,
            [action.id]: { ...task, assigneeId: action.assigneeId, updatedAt: Date.now() },
          },
          activity: [ev, ...s.activity],
        },
        "Task reassigned",
        `${task.code} -> ${agentName(s, action.assigneeId)}`,
        "ok",
      );
    }
    case "toggleSkill": {
      const ag = s.agents[action.agentId];
      if (!ag) return s;
      const has = ag.skills.includes(action.skill);
      const skills = has
        ? ag.skills.filter((x) => x !== action.skill)
        : [...ag.skills, action.skill];
      const ev: ActivityEvent = {
        id: uid("ev"),
        companyId: ag.companyId,
        ts: Date.now(),
        actorId: "you",
        kind: "system",
        message: `${has ? "Uninstalled" : "Installed"} skill '${action.skill}' ${has ? "from" : "on"} ${ag.name}`,
      };
      return pushToast(
        {
          ...s,
          agents: { ...s.agents, [action.agentId]: { ...ag, skills } },
          activity: [ev, ...s.activity],
        },
        has ? "Skill uninstalled" : "Skill installed",
        `${action.skill} ${has ? "removed from" : "added to"} ${ag.name}.`,
        has ? "warn" : "ok",
      );
    }
    case "updateTask": {
      const task = s.tasks[action.id];
      if (!task) return s;
      return pushToast(
        {
          ...s,
          tasks: {
            ...s.tasks,
            [action.id]: { ...task, ...action.patch, updatedAt: Date.now() },
          },
        },
        "Task updated",
        task.code,
        "ok",
      );
    }
    case "createGoal": {
      const id = uid("goal");
      const goal = {
        id,
        companyId: s.activeCompanyId,
        title: action.title,
        level: action.level,
        parentId: action.parentId,
        ownerId: action.ownerId,
        due: action.due,
        krs: [],
      };
      return pushToast(
        {
          ...s,
          goals: { ...s.goals, [id]: goal },
          activity: logEvent(s, {
            companyId: s.activeCompanyId,
            actorId: "you",
            kind: "goal",
            message: `Created goal: ${action.title}`,
          }),
        },
        "Goal created",
        action.title,
        "ok",
      );
    }
    case "updateGoal": {
      const goal = s.goals[action.id];
      if (!goal) return s;
      return {
        ...s,
        goals: { ...s.goals, [action.id]: { ...goal, ...action.patch } },
      };
    }
    case "upsertKR": {
      const goal = s.goals[action.goalId];
      if (!goal) return s;
      const existing = action.kr.id
        ? goal.krs.find((k) => k.id === action.kr.id)
        : undefined;
      const krs = existing
        ? goal.krs.map((k) => (k.id === existing.id ? { ...k, ...action.kr, id: k.id } : k))
        : [
            ...goal.krs,
            {
              id: uid("kr"),
              title: action.kr.title,
              target: action.kr.target ?? 100,
              current: action.kr.current ?? 0,
              unit: action.kr.unit ?? "",
            },
          ];
      return { ...s, goals: { ...s.goals, [goal.id]: { ...goal, krs } } };
    }
    case "removeKR": {
      const goal = s.goals[action.goalId];
      if (!goal) return s;
      return {
        ...s,
        goals: {
          ...s.goals,
          [goal.id]: { ...goal, krs: goal.krs.filter((k) => k.id !== action.krId) },
        },
      };
    }
    case "hireAgent": {
      const id = uid("agent");
      const color =
        AVATAR_COLORS[Object.keys(s.agents).length % AVATAR_COLORS.length];
      const agent: Agent = {
        id,
        companyId: s.activeCompanyId,
        name: action.name,
        title: action.title,
        department: action.department,
        kind: action.kind,
        runtime: action.runtime,
        model: action.model,
        managerId: action.managerId,
        status: "idle",
        heartbeat: action.heartbeat,
        monthlyBudget: action.monthlyBudget,
        spent: 0,
        successRate: 1,
        tasksCompleted: 0,
        avgTaskHours: 0,
        skills: action.skills,
        hiredAt: new Date().toISOString().slice(0, 10),
        color,
      };
      return pushToast(
        {
          ...s,
          agents: { ...s.agents, [id]: agent },
          activity: logEvent(s, {
            companyId: s.activeCompanyId,
            actorId: "you",
            kind: "governance",
            message: `Hired ${action.name} as ${action.title} (${action.department})`,
          }),
        },
        "Hired",
        `${action.name} joined ${action.department}.`,
        "ok",
      );
    }
    case "updateAgent": {
      const agent = s.agents[action.id];
      if (!agent) return s;
      return pushToast(
        { ...s, agents: { ...s.agents, [action.id]: { ...agent, ...action.patch } } },
        "Agent updated",
        agent.name,
        "ok",
      );
    }
    case "terminateAgent": {
      const agent = s.agents[action.id];
      if (!agent) return s;
      return pushToast(
        {
          ...s,
          agents: { ...s.agents, [action.id]: { ...agent, status: "offline" } },
          activity: logEvent(s, {
            companyId: agent.companyId,
            actorId: "you",
            kind: "governance",
            message: `Terminated ${agent.name} (${agent.title})`,
          }),
        },
        "Agent terminated",
        `${agent.name} is now offline. Context preserved.`,
        "warn",
      );
    }
    case "addCustomSkill": {
      const skill = {
        id: uid("skill"),
        name: action.name,
        pack: "Custom",
        packUrl: "",
        category: action.category,
        blurb: action.blurb,
      };
      return pushToast(
        { ...s, customSkills: [...s.customSkills, skill] },
        "Skill added",
        `${action.name} is now installable.`,
        "ok",
      );
    }
    case "removeCustomSkill": {
      const skill = s.customSkills.find((k) => k.id === action.id);
      if (!skill) return s;
      // Also unassign it from any agent that had it installed.
      const agents = Object.fromEntries(
        Object.entries(s.agents).map(([id, ag]) => [
          id,
          ag.skills.includes(skill.name)
            ? { ...ag, skills: ag.skills.filter((x) => x !== skill.name) }
            : ag,
        ]),
      );
      return pushToast(
        { ...s, agents, customSkills: s.customSkills.filter((k) => k.id !== action.id) },
        "Skill removed",
        `${skill.name} deleted from the registry.`,
        "warn",
      );
    }
    case "deleteTask": {
      const task = s.tasks[action.id];
      if (!task) return s;
      const { [action.id]: _drop, ...tasks } = s.tasks;
      const runs = Object.fromEntries(
        Object.entries(s.runs).filter(([, r]) => r.taskId !== action.id),
      );
      return pushToast(
        {
          ...s,
          tasks,
          runs,
          selectedTaskId: s.selectedTaskId === action.id ? undefined : s.selectedTaskId,
          activity: logEvent(s, {
            companyId: task.companyId,
            actorId: "you",
            kind: "task",
            message: `Deleted ${task.code}: ${task.title}`,
          }),
        },
        "Task deleted",
        `${task.code} removed.`,
        "warn",
      );
    }
    case "deleteGoal": {
      const goal = s.goals[action.id];
      if (!goal) return s;
      const { [action.id]: _drop, ...goals } = s.goals;
      // Unlink children and tasks that pointed at it.
      for (const [gid, g] of Object.entries(goals)) {
        if (g.parentId === action.id) goals[gid] = { ...g, parentId: undefined };
      }
      const tasks = Object.fromEntries(
        Object.entries(s.tasks).map(([tid, t]) => [
          tid,
          t.goalId === action.id ? { ...t, goalId: undefined } : t,
        ]),
      );
      return pushToast(
        {
          ...s,
          goals,
          tasks,
          activity: logEvent(s, {
            companyId: goal.companyId,
            actorId: "you",
            kind: "goal",
            message: `Deleted goal: ${goal.title}`,
          }),
        },
        "Goal deleted",
        goal.title,
        "warn",
      );
    }
    case "toggleAutopilot": {
      const on = !s.autopilot;
      return pushToast(
        {
          ...s,
          autopilot: on,
          activity: logEvent(s, {
            companyId: s.activeCompanyId,
            actorId: "you",
            kind: "system",
            message: on
              ? "Autopilot enabled: heartbeats now dispatch real agent runs"
              : "Autopilot disabled",
          }),
        },
        on ? "Autopilot on" : "Autopilot off",
        on
          ? "Working AI agents will pick up their open tasks on heartbeat."
          : "Agents only run when you press Run agent.",
        on ? "ok" : "warn",
      );
    }
    case "createCompany": {
      const id = action.id ?? uid("co");
      const company: Company = {
        id,
        name: action.name,
        industry: action.industry,
        mission: action.mission,
        stage: action.stage,
        northStar: { label: action.northStarLabel, value: "0", delta: "+0%", up: true },
        monthlyBurnLimit: action.monthlyBurnLimit,
        budgets: [
          { department: "Engineering", limit: Math.round(action.monthlyBurnLimit * 0.5), spent: 0 },
          { department: "Product", limit: Math.round(action.monthlyBurnLimit * 0.2), spent: 0 },
          { department: "Marketing", limit: Math.round(action.monthlyBurnLimit * 0.2), spent: 0 },
          { department: "Operations", limit: Math.round(action.monthlyBurnLimit * 0.1), spent: 0 },
        ],
        ledger: [],
      };
      const founder: Agent = {
        id: uid("agent"),
        companyId: id,
        name: "You",
        title: "Founder",
        department: "Executive",
        kind: "human",
        runtime: "Human",
        status: "working",
        heartbeat: "always",
        monthlyBudget: 0,
        spent: 0,
        successRate: 1,
        tasksCompleted: 0,
        avgTaskHours: 0,
        skills: [],
        hiredAt: new Date().toISOString().slice(0, 10),
        color: "rose",
      };
      // Agent-first: every company starts with an AI Chief of Staff who
      // immediately drafts the operating plan from the mission.
      const cosId = action.cosId ?? uid("agent");
      const cos: Agent = {
        id: cosId,
        companyId: id,
        name: "Astra Vale",
        title: "Chief of Staff",
        department: "Executive",
        kind: "ai",
        runtime: "Kimi Code",
        model: "kimi-k2",
        managerId: founder.id,
        status: "working",
        heartbeat: "every 30m",
        monthlyBudget: Math.max(100, Math.round(action.monthlyBurnLimit * 0.05)),
        spent: 0,
        successRate: 1,
        tasksCompleted: 0,
        avgTaskHours: 0,
        skills: [],
        hiredAt: new Date().toISOString().slice(0, 10),
        color: "violet",
        lastHeartbeat: Date.now(),
      };
      const foundingTaskId = action.foundingTaskId ?? uid("task");
      const now = Date.now();
      const foundingTask: Task = {
        id: foundingTaskId,
        companyId: id,
        code: "OPS-1",
        title: "Founding plan: goals, first work, first hires",
        description: `Read the mission and draft the initial operating plan for ${action.name}.`,
        status: "in_progress",
        priority: "p0",
        assigneeId: cosId,
        createdAt: now,
        updatedAt: now,
        cost: 0,
        tokens: 0,
        progress: 0.05,
        thread: [
          {
            id: uid("m"),
            authorId: "you",
            ts: now,
            body: `Company founded. ${cos.name} is drafting the operating plan from the mission.`,
          },
        ],
        toolCalls: [],
      };
      return pushToast(
        {
          ...s,
          companies: { ...s.companies, [id]: company },
          agents: { ...s.agents, [founder.id]: founder, [cosId]: cos },
          tasks: { ...s.tasks, [foundingTaskId]: foundingTask },
          activeCompanyId: id,
          view: "command",
          activity: logEvent(s, {
            companyId: id,
            actorId: "you",
            kind: "governance",
            message: `Founded ${action.name} (${action.industry})`,
          }),
        },
        "Company created",
        `${action.name} is live. ${cos.name} is drafting the founding plan.`,
        "ok",
      );
    }
    case "applyFoundingPlan": {
      const company = s.companies[action.companyId];
      const cos = s.agents[action.cosId];
      if (!company || !cos) return s;
      const now = Date.now();
      const plan = action.plan;

      // Mission goal at the root, then the drafted goals beneath it.
      const missionGoalId = uid("goal");
      const goals: State["goals"] = {
        ...s.goals,
        [missionGoalId]: {
          id: missionGoalId,
          companyId: company.id,
          title: company.mission || `Make ${company.name} succeed`,
          level: "mission",
          ownerId: action.cosId,
          due: "Ongoing",
          krs: [],
        },
      };
      let firstCompanyGoalId: string | undefined;
      for (const g of plan.goals.slice(0, 5)) {
        const gid = uid("goal");
        if (!firstCompanyGoalId && g.level === "company") firstCompanyGoalId = gid;
        goals[gid] = {
          id: gid,
          companyId: company.id,
          title: g.title,
          level: g.level === "team" ? "team" : "company",
          parentId: g.level === "team" && firstCompanyGoalId ? firstCompanyGoalId : missionGoalId,
          ownerId: action.cosId,
          due: g.due || "Q4 2026",
          krs: (g.krs ?? []).slice(0, 4).map((kr) => ({
            id: uid("kr"),
            title: kr.title,
            target: kr.target || 100,
            current: 0,
            unit: kr.unit ?? "",
          })),
        };
      }

      // Hires: AI teammates the CoS proposed.
      const agents: State["agents"] = { ...s.agents };
      const hiredIds: string[] = [];
      for (const h of plan.hires.slice(0, 4)) {
        const aid = uid("agent");
        hiredIds.push(aid);
        agents[aid] = {
          id: aid,
          companyId: company.id,
          name: h.name,
          title: h.title,
          department: h.department || "Operations",
          kind: "ai",
          runtime: "Kimi Code",
          model: "kimi-k2",
          managerId: action.cosId,
          status: "working",
          heartbeat: "every 1h",
          monthlyBudget: Math.max(50, Math.round(company.monthlyBurnLimit * 0.08)),
          spent: 0,
          successRate: 1,
          tasksCompleted: 0,
          avgTaskHours: 0,
          skills: (h.skills ?? []).slice(0, 5),
          hiredAt: new Date().toISOString().slice(0, 10),
          color: AVATAR_COLORS[Object.keys(agents).length % AVATAR_COLORS.length],
        };
      }

      // Starter tasks, round-robined across the new team (CoS included).
      const tasks: State["tasks"] = { ...s.tasks };
      const pool = [action.cosId, ...hiredIds];
      let code = 1;
      for (const t of plan.tasks.slice(0, 6)) {
        const tid = uid("task");
        code += 1;
        tasks[tid] = {
          id: tid,
          companyId: company.id,
          code: `OPS-${code}`,
          title: t.title,
          description: t.description ?? "",
          status: "todo",
          priority: t.priority ?? "p2",
          assigneeId: pool[(code - 2) % pool.length],
          goalId: firstCompanyGoalId,
          delegatedBy: action.cosId,
          createdAt: now,
          updatedAt: now,
          cost: 0,
          tokens: 0,
          progress: 0,
          thread: [
            {
              id: uid("m"),
              authorId: action.cosId,
              ts: now,
              body: `Drafted in the founding plan. ${t.description ?? ""}`.trim(),
            },
          ],
          toolCalls: [],
        };
      }

      // Close out the founding task with the plan summary.
      const founding = tasks[action.taskId];
      if (founding) {
        tasks[action.taskId] = {
          ...founding,
          status: "done",
          progress: 1,
          updatedAt: now,
          thread: [
            ...founding.thread,
            { id: uid("m"), authorId: action.cosId, ts: now, body: plan.summary },
          ],
        };
      }

      const northStar = plan.northStar?.label
        ? { label: plan.northStar.label, value: plan.northStar.value || "0", delta: "+0%", up: true }
        : company.northStar;

      return pushToast(
        {
          ...s,
          companies: { ...s.companies, [company.id]: { ...company, northStar } },
          goals,
          agents,
          tasks,
          activity: logEvent(s, {
            companyId: company.id,
            actorId: action.cosId,
            kind: "governance",
            message: `Founding plan applied: ${plan.goals.length} goals, ${plan.tasks.length} tasks, ${plan.hires.length} hires`,
          }),
        },
        "Founding plan ready",
        `${cos.name} drafted goals, starter work, and the first team.`,
        "ok",
      );
    }
    case "runStarted": {
      const agent = s.agents[action.run.agentId];
      return {
        ...s,
        runs: { ...s.runs, [action.run.id]: action.run },
        agents: agent
          ? { ...s.agents, [agent.id]: { ...agent, lastHeartbeat: action.run.startedAt } }
          : s.agents,
      };
    }
    case "runFinished": {
      const run = s.runs[action.runId];
      if (!run) return s;
      const now = Date.now();
      const finished: RunRecord = {
        ...run,
        status: action.ok ? "done" : "error",
        finishedAt: now,
        durationMs: action.durationMs,
        tokens: action.tokens,
        costUsd: action.costUsd,
        summary: action.reply.slice(0, 200),
      };
      let next: State = { ...s, runs: { ...s.runs, [run.id]: finished } };
      if (!action.ok) {
        return pushToast(
          {
            ...next,
            activity: logEvent(next, {
              companyId: run.companyId,
              actorId: run.agentId,
              kind: "task",
              message: `Run failed on ${s.tasks[run.taskId]?.code ?? "task"}: ${action.reply.slice(0, 80)}`,
              taskId: run.taskId,
            }),
          },
          "Agent run failed",
          action.reply.slice(0, 120),
          "err",
        );
      }
      const task = next.tasks[run.taskId];
      const agent = next.agents[run.agentId];
      if (task && agent) {
        const progress = Math.min(0.95, +(task.progress + 0.15).toFixed(2));
        const updatedTask: Task = {
          ...task,
          progress,
          status: task.status === "todo" || task.status === "backlog" ? "in_progress" : task.status,
          updatedAt: now,
          cost: +(task.cost + action.costUsd).toFixed(2),
          tokens: task.tokens + action.tokens,
          thread: [...task.thread, { id: uid("m"), authorId: agent.id, ts: now, body: action.reply }],
          toolCalls: [
            ...task.toolCalls,
            {
              id: uid("tc"),
              ts: now,
              tool: "kimi",
              summary: `${run.source} run, ${(action.durationMs / 1000).toFixed(1)}s, ~${action.tokens.toLocaleString()} tok`,
              ok: true,
            },
          ],
        };
        const company = next.companies[run.companyId];
        const entry: LedgerEntry = {
          id: uid("led"),
          ts: now,
          agentId: agent.id,
          taskCode: task.code,
          tokens: action.tokens,
          cost: action.costUsd,
          model: agent.model ?? "kimi-k2",
        };
        const budgets = company.budgets.map((b) =>
          b.department === agent.department
            ? { ...b, spent: +(b.spent + action.costUsd).toFixed(2) }
            : b,
        );
        next = {
          ...next,
          tasks: { ...next.tasks, [task.id]: updatedTask },
          agents: {
            ...next.agents,
            [agent.id]: {
              ...agent,
              spent: +(agent.spent + action.costUsd).toFixed(2),
              tasksCompleted: agent.tasksCompleted + (progress >= 0.95 ? 1 : 0),
            },
          },
          companies: {
            ...next.companies,
            [company.id]: { ...company, budgets, ledger: [...company.ledger, entry].slice(-200) },
          },
          activity: logEvent(next, {
            companyId: run.companyId,
            actorId: agent.id,
            kind: "task",
            message: `Worked ${task.code} via kimi (${(action.durationMs / 1000).toFixed(1)}s, $${action.costUsd.toFixed(3)})`,
            taskId: task.id,
            amount: action.costUsd,
          }),
        };
        return pushToast(
          next,
          "Agent work applied",
          `${task.code} advanced to ${Math.round(progress * 100)}%.`,
          "ok",
        );
      }
      return next;
    }
    case "requestRunApproval": {
      const agent = s.agents[action.agentId];
      const task = s.tasks[action.taskId];
      if (!agent || !task) return s;
      // Skip if an identical pending approval already exists.
      const dupe = Object.values(s.approvals).some(
        (a) => a.status === "pending" && a.agentId === action.agentId && a.taskId === action.taskId,
      );
      if (dupe) return s;
      const id = uid("ap");
      const approval: Approval = {
        id,
        companyId: task.companyId,
        type: "spend",
        title: `${agent.name} needs budget to run ${task.code}`,
        rationale: action.reason,
        requestedBy: agent.id,
        amount: action.amount,
        status: "pending",
        createdAt: Date.now(),
        checks: [
          { name: "budget", passed: false, detail: `${agent.name} has used ${Math.round((agent.spent / Math.max(agent.monthlyBudget, 1)) * 100)}% of monthly budget` },
          { name: "task-alignment", passed: true, detail: `${task.code} is assigned to this agent` },
        ],
        agentId: agent.id,
        taskId: task.id,
      };
      return pushToast(
        {
          ...s,
          approvals: { ...s.approvals, [id]: approval },
          activity: logEvent(s, {
            companyId: task.companyId,
            actorId: agent.id,
            kind: "approval",
            message: `Requested budget approval to run ${task.code}`,
            taskId: task.id,
          }),
        },
        "Approval needed",
        `${agent.name} is over budget; approve to let the run proceed.`,
        "warn",
      );
    }
    case "applyAgentWork": {
      const task = s.tasks[action.taskId];
      const agent = s.agents[action.agentId];
      if (!task || !agent) return s;
      const now = Date.now();
      const progress = Math.min(0.95, +(task.progress + 0.15).toFixed(2));
      const updated: Task = {
        ...task,
        progress,
        status: task.status === "todo" || task.status === "backlog" ? "in_progress" : task.status,
        updatedAt: now,
        thread: [
          ...task.thread,
          { id: uid("m"), authorId: agent.id, ts: now, body: action.reply },
        ],
        toolCalls: [
          ...task.toolCalls,
          {
            id: uid("tc"),
            ts: now,
            tool: "kimi",
            summary: `kimi -p (local) task execution, ${(action.durationMs / 1000).toFixed(1)}s`,
            ok: true,
          },
        ],
      };
      return pushToast(
        {
          ...s,
          tasks: { ...s.tasks, [task.id]: updated },
          activity: logEvent(s, {
            companyId: task.companyId,
            actorId: agent.id,
            kind: "task",
            message: `Worked ${task.code} locally via kimi (${(action.durationMs / 1000).toFixed(1)}s)`,
            taskId: task.id,
          }),
        },
        "Agent work applied",
        `${task.code} advanced to ${Math.round(progress * 100)}%.`,
        "ok",
      );
    }
    case "kimiFlow":
      return { ...s, kimi: { ...s.kimi, ...action.patch } };
    case "kimiDisconnect":
      return pushToast(
        { ...s, kimi: { status: "disconnected" } },
        "Kimi disconnected",
        "The OAuth connection was removed from this device.",
        "warn",
      );
    case "addToast":
      return { ...s, toasts: [...s.toasts.slice(-3), action.toast] };
    case "dismissToast":
      return { ...s, toasts: s.toasts.filter((t) => t.id !== action.id) };
    default:
      return s;
  }
}

// ---- context ---------------------------------------------------------------

interface Store {
  state: State;
  dispatch: React.Dispatch<Action>;
}

const StoreCtx = createContext<Store | null>(null);

// Actions that must NOT trigger a SQLite write: pure UI state, the ambient
// simulation heartbeat, hydration echoes, and the Kimi connection (which
// persists to localStorage, not the domain snapshot). Everything else is a
// real domain edit and marks the store dirty.
const NON_DIRTY: ReadonlySet<Action["type"]> = new Set([
  "navigate",
  "selectAgent",
  "selectTask",
  "palette",
  "tick",
  "toggleSim",
  "hydrate",
  "addToast",
  "dismissToast",
  "kimiFlow",
  "kimiDisconnect",
]);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, baseDispatch] = useReducer(reducer, undefined, initState);

  // Multi-tab safety: each tab gets an id, only dirty (user/domain) edits are
  // persisted, and every successful write is broadcast so other tabs re-
  // hydrate instead of clobbering each other with stale whole-state PUTs.
  const dirtyRef = useRef(false);
  const clientIdRef = useRef(uid("tab"));
  const chanRef = useRef<BroadcastChannel | null>(null);

  const dispatch: React.Dispatch<Action> = useCallback(
    (action: Action) => {
      if (!NON_DIRTY.has(action.type)) dirtyRef.current = true;
      baseDispatch(action);
    },
    [],
  );

  // Hydrate from the SQLite snapshot (via the state API). If none exists,
  // mark hydrated so the seeded world starts persisting.
  useEffect(() => {
    let cancelled = false;
    fetch("/api/state")
      .then(async (r) => {
        if (cancelled) return;
        if (r.status === 200) {
          const snapshot = (await r.json()) as PersistedSnapshot;
          if (snapshot && snapshot.companies) {
            dispatch({ type: "hydrate", snapshot });
            return;
          }
        }
        dispatch({ type: "hydrate", snapshot: persistable(seedState()) });
      })
      .catch(() => {
        if (!cancelled) dispatch({ type: "hydrate", snapshot: persistable(seedState()) });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Debounce-persist domain state to SQLite, but only after a real edit.
  // Ticks and toasts no longer trigger writes, which is what lets multiple
  // tabs coexist without constantly overwriting each other.
  useEffect(() => {
    if (!state.hydrated || !dirtyRef.current) return;
    const id = window.setTimeout(() => {
      dirtyRef.current = false;
      const body = JSON.stringify(persistable(state));
      const put = (attempt: number) => {
        fetch("/api/state", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body,
        })
          .then((r) => {
            if (r.ok) {
              chanRef.current?.postMessage({ sender: clientIdRef.current });
            } else if (attempt < 3) {
              dirtyRef.current = true;
              window.setTimeout(() => put(attempt + 1), 2500);
            }
          })
          .catch(() => {
            // persistence is best-effort; retry a couple of times, then the
            // app keeps working in-memory until the next edit
            if (attempt < 3) {
              dirtyRef.current = true;
              window.setTimeout(() => put(attempt + 1), 2500);
            }
          });
      };
      put(0);
    }, 800);
    return () => window.clearTimeout(id);
  }, [state]);

  // Cross-tab convergence: when another tab writes, pull the fresh snapshot.
  // Hydrate is non-dirty, so this never echoes back into another write.
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const chan = new BroadcastChannel("meridian-state");
    chanRef.current = chan;
    chan.onmessage = (e: MessageEvent) => {
      if (!e.data || e.data.sender === clientIdRef.current) return;
      fetch("/api/state")
        .then(async (r) => {
          if (r.status === 200) {
            const snapshot = (await r.json()) as PersistedSnapshot;
            if (snapshot && snapshot.companies) {
              baseDispatch({ type: "hydrate", snapshot });
            }
          }
        })
        .catch(() => {
          // snapshot fetch failed - this tab keeps its own copy
        });
    };
    return () => {
      chan.close();
      chanRef.current = null;
    };
  }, []);

  // Persist the Kimi connection (never the device code).
  useEffect(() => {
    try {
      if (state.kimi.status === "connected") {
        const { deviceCode: _drop, ...persist } = state.kimi;
        window.localStorage.setItem(KIMI_STORAGE_KEY, JSON.stringify(persist));
      } else if (state.kimi.status === "disconnected") {
        window.localStorage.removeItem(KIMI_STORAGE_KEY);
      }
    } catch {
      // storage unavailable - non-fatal
    }
  }, [state.kimi]);

  useEffect(() => {
    const id = window.setInterval(() => dispatch({ type: "tick" }), 2600);
    return () => window.clearInterval(id);
  }, []);

  // Autopilot: when enabled, working AI agents pick up their open tasks on a
  // real heartbeat and execute through the local Kimi runtime. One dispatch
  // per sweep keeps the queue shallow; per-agent cooldown stops thrash.
  const stateRef = useRef(state);
  stateRef.current = state;
  const autopilotBusyRef = useRef(false);
  useEffect(() => {
    if (!state.autopilot) return;
    const AGENT_COOLDOWN_MS = 5 * 60_000;
    const sweep = async () => {
      const s = stateRef.current;
      if (!s.autopilot || autopilotBusyRef.current) return;
      const now = Date.now();
      const candidates = Object.values(s.tasks)
        .filter((t) => t.companyId === s.activeCompanyId)
        .filter((t) => t.status === "todo" || t.status === "in_progress")
        .map((t) => ({ task: t, agent: s.agents[t.assigneeId] }))
        .filter(({ agent }) =>
          agent && agent.kind === "ai" && agent.status === "working" &&
          (!agent.lastHeartbeat || now - agent.lastHeartbeat > AGENT_COOLDOWN_MS))
        // No pending approval gate, or an approval that was granted
        .filter(({ task, agent }) =>
          !hasPendingRunApproval(s, agent!.id, task.id) &&
          (!budgetBlockReason(agent!) || isRunApproved(s, agent!.id, task.id)))
        // Skip tasks that already have a live run
        .filter(({ task }) =>
          !Object.values(s.runs).some((r) => r.taskId === task.id && r.status === "running"))
        .sort((a, b) => a.task.priority.localeCompare(b.task.priority));
      const next = candidates[0];
      if (!next || !next.agent) return;
      autopilotBusyRef.current = true;
      try {
        await executeAgentRun(s, dispatch, next.task, next.agent, "autopilot");
      } finally {
        autopilotBusyRef.current = false;
      }
    };
    const id = window.setInterval(sweep, 30_000);
    const kickoff = window.setTimeout(sweep, 3_000);
    return () => {
      window.clearInterval(id);
      window.clearTimeout(kickoff);
    };
  }, [state.autopilot]);

  // Toast auto-dismiss.
  useEffect(() => {
    if (state.toasts.length === 0) return;
    const id = window.setTimeout(
      () => dispatch({ type: "dismissToast", id: state.toasts[0].id }),
      5200,
    );
    return () => window.clearTimeout(id);
  }, [state.toasts]);

  // Cmd/Ctrl+K palette.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        dispatch({ type: "palette", open: !state.paletteOpen });
      }
      if (e.key === "Escape" && state.paletteOpen) {
        dispatch({ type: "palette", open: false });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state.paletteOpen]);

  return <StoreCtx.Provider value={{ state, dispatch }}>{children}</StoreCtx.Provider>;
}

export function useStore(): Store {
  const ctx = useContext(StoreCtx);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return ctx;
}

// ---- selectors ---------------------------------------------------------------

export function useCompany() {
  const { state } = useStore();
  return state.companies[state.activeCompanyId];
}

export function companyAgents(s: State, companyId: string) {
  return Object.values(s.agents).filter((a) => a.companyId === companyId);
}

export function companyTasks(s: State, companyId: string) {
  return Object.values(s.tasks).filter((t) => t.companyId === companyId);
}

export function companyGoals(s: State, companyId: string) {
  return Object.values(s.goals).filter((g) => g.companyId === companyId);
}

export function companyApprovals(s: State, companyId: string) {
  return Object.values(s.approvals).filter((a) => a.companyId === companyId);
}

export function agentName(s: State, id: string): string {
  if (id === "you") return "You";
  return s.agents[id]?.name ?? "System";
}
