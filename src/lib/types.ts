// Meridian Company OS - domain model

export type ID = string;

export type AgentStatus = "working" | "idle" | "paused" | "blocked" | "offline";
export type AgentKind = "ai" | "human";

export type SkillCategory =
  | "developer"
  | "design"
  | "marketing"
  | "social"
  | "finance"
  | "operations"
  | "legal";

export interface Skill {
  id: ID;
  name: string;
  pack: string; // collection it ships in, e.g. "Marketing Suite (45)"
  packUrl: string;
  category: SkillCategory;
  blurb: string;
}

export interface Agent {
  id: ID;
  companyId: ID;
  name: string;
  title: string; // e.g. "Chief Technology Officer"
  department: string; // e.g. "Engineering"
  kind: AgentKind;
  runtime?: string; // "Codex", "Claude Code", "OpenClaw", "Human"
  model?: string; // "gpt-5.5", "claude-opus-4.7"
  managerId?: ID;
  status: AgentStatus;
  heartbeat: string; // "every 15m", "on demand"
  monthlyBudget: number; // USD
  spent: number; // USD this month
  successRate: number; // 0..1
  tasksCompleted: number;
  avgTaskHours: number;
  skills: string[];
  hiredAt: string; // ISO
  color: string; // avatar hue key
  lastHeartbeat?: number; // epoch ms
}

export type GoalLevel = "mission" | "company" | "team";

export interface KeyResult {
  id: ID;
  title: string;
  target: number;
  current: number;
  unit: string; // "$", "%", "users", ""
}

export interface Goal {
  id: ID;
  companyId: ID;
  title: string;
  level: GoalLevel;
  parentId?: ID;
  ownerId: ID;
  due: string; // e.g. "Q3 2026"
  krs: KeyResult[];
}

export type TaskStatus =
  | "backlog"
  | "todo"
  | "in_progress"
  | "in_review"
  | "blocked"
  | "done";
export type Priority = "p0" | "p1" | "p2" | "p3";

export interface ThreadMsg {
  id: ID;
  authorId: ID; // agent id or "you"
  ts: number;
  body: string;
}

export interface ToolCall {
  id: ID;
  ts: number;
  tool: string; // "shell", "web_search", "file_write"
  summary: string;
  ok: boolean;
}

export interface Task {
  id: ID;
  companyId: ID;
  code: string; // "MER-1042"
  title: string;
  description: string;
  status: TaskStatus;
  priority: Priority;
  assigneeId: ID;
  goalId?: ID;
  delegatedBy?: ID; // agent who delegated
  createdAt: number;
  updatedAt: number;
  dueAt?: number;
  cost: number; // USD spent so far
  tokens: number;
  progress: number; // 0..1
  thread: ThreadMsg[];
  toolCalls: ToolCall[];
}

export type ApprovalType =
  | "hire"
  | "spend"
  | "override"
  | "publish"
  | "terminate";
export type ApprovalStatus = "pending" | "approved" | "rejected";

export interface PolicyCheck {
  name: string;
  passed: boolean;
  detail: string;
}

export interface Approval {
  id: ID;
  companyId: ID;
  type: ApprovalType;
  title: string;
  rationale: string;
  requestedBy: ID;
  amount?: number;
  status: ApprovalStatus;
  createdAt: number;
  checks: PolicyCheck[];
  diff?: { label: string; before: string; after: string }[];
  decidedAt?: number;
  decidedBy?: string;
  // Run-gating approvals point back at the agent/task they unblock.
  agentId?: ID;
  taskId?: ID;
}

export type ActivityKind =
  | "heartbeat"
  | "task"
  | "delegation"
  | "spend"
  | "approval"
  | "governance"
  | "goal"
  | "system";

export interface ActivityEvent {
  id: ID;
  companyId: ID;
  ts: number;
  actorId: ID;
  kind: ActivityKind;
  message: string;
  taskId?: ID;
  amount?: number;
}

export interface BudgetLine {
  department: string;
  limit: number;
  spent: number;
}

export interface LedgerEntry {
  id: ID;
  ts: number;
  agentId: ID;
  taskCode?: string;
  tokens: number;
  cost: number;
  model: string;
}

// A real local agent execution (kimi CLI) tracked end to end.
export type RunStatus = "running" | "done" | "error";
export type RunSource = "manual" | "autopilot" | "space" | "founding";

export interface RunRecord {
  id: ID;
  companyId: ID;
  taskId: ID;
  agentId: ID;
  status: RunStatus;
  source: RunSource;
  startedAt: number;
  finishedAt?: number;
  durationMs?: number;
  tokens?: number; // estimated total tokens for the run
  costUsd?: number; // estimated cost at k2 rates
  summary?: string; // reply snippet or error text
}

// What the founding Chief of Staff drafts from the mission (parsed from the
// Kimi run's JSON reply).
export interface FoundingPlan {
  northStar?: { label: string; value: string };
  goals: Array<{
    title: string;
    level: "company" | "team";
    due: string;
    krs: Array<{ title: string; target: number; unit: string }>;
  }>;
  tasks: Array<{ title: string; description: string; priority: Priority }>;
  hires: Array<{ name: string; title: string; department: string; skills: string[] }>;
  summary: string;
}

export interface Company {
  id: ID;
  name: string;
  industry: string;
  mission: string;
  northStar: { label: string; value: string; delta: string; up: boolean };
  stage: string;
  budgets: BudgetLine[];
  monthlyBurnLimit: number;
  ledger: LedgerEntry[];
}

// Kimi OAuth device-flow connection (RFC 8628)

export type KimiConnStatus =
  | "disconnected"
  | "pending"
  | "connected"
  | "error";

export interface KimiConnection {
  status: KimiConnStatus;
  userCode?: string;
  verificationUri?: string;
  deviceCode?: string; // held only while pending
  interval?: number; // poll interval seconds
  expiresAt?: number; // device-code expiry (epoch s)
  connectedAt?: number; // epoch ms
  scope?: string;
  tokenExpiresAt?: number; // access-token expiry (epoch s)
  error?: string;
}

// Store state

export interface Toast {
  id: ID;
  title: string;
  body?: string;
  tone: "ok" | "warn" | "err";
}

export type ViewId =
  | "command"
  | "org"
  | "goals"
  | "work"
  | "agents"
  | "skills"
  | "space"
  | "approvals"
  | "finance"
  | "activity"
  | "reports"
  | "portfolio";

export interface State {
  companies: Record<ID, Company>;
  agents: Record<ID, Agent>;
  goals: Record<ID, Goal>;
  tasks: Record<ID, Task>;
  approvals: Record<ID, Approval>;
  runs: Record<ID, RunRecord>;
  activity: ActivityEvent[];
  customSkills: Skill[];
  activeCompanyId: ID;
  view: ViewId;
  selectedAgentId?: ID;
  selectedTaskId?: ID;
  paletteOpen: boolean;
  simRunning: boolean;
  autopilot: boolean; // heartbeat scheduler dispatches real agent runs
  clock: number; // epoch ms of last tick
  toasts: Toast[];
  kimi: KimiConnection;
  hydrated: boolean; // true once the SQLite snapshot has loaded (or none exists)
}

export type Action =
  | { type: "navigate"; view: ViewId }
  | { type: "setCompany"; id: ID }
  | { type: "selectAgent"; id?: ID }
  | { type: "selectTask"; id?: ID }
  | { type: "palette"; open: boolean }
  | { type: "tick" } // simulation heartbeat
  | { type: "toggleSim" }
  | { type: "decideApproval"; id: ID; approve: boolean }
  | { type: "pauseAgent"; id: ID }
  | { type: "resumeAgent"; id: ID }
  | { type: "moveTask"; id: ID; status: TaskStatus }
  | {
      type: "createTask";
      id?: ID; // caller may supply so it can deep-link after creation
      title: string;
      assigneeId?: ID;
      priority?: Priority;
      goalId?: ID;
      description?: string;
      by?: string; // actor label for activity, e.g. "you" or an agent id
    }
  | { type: "assignTask"; id: ID; assigneeId: ID }
  | { type: "toggleSkill"; agentId: ID; skill: string }
  | { type: "hydrate"; snapshot: PersistedSnapshot }
  | {
      type: "updateTask";
      id: ID;
      patch: Partial<Pick<Task, "title" | "description" | "priority" | "assigneeId" | "goalId" | "dueAt">>;
    }
  | {
      type: "createGoal";
      title: string;
      level: GoalLevel;
      parentId?: ID;
      ownerId: ID;
      due: string;
    }
  | { type: "updateGoal"; id: ID; patch: Partial<Pick<Goal, "title" | "due" | "ownerId">> }
  | { type: "upsertKR"; goalId: ID; kr: Partial<KeyResult> & { title: string } }
  | { type: "removeKR"; goalId: ID; krId: ID }
  | {
      type: "hireAgent";
      name: string;
      title: string;
      department: string;
      kind: AgentKind;
      runtime?: string;
      model?: string;
      managerId?: ID;
      monthlyBudget: number;
      heartbeat: string;
      skills: string[];
    }
  | {
      type: "updateAgent";
      id: ID;
      patch: Partial<Pick<Agent, "title" | "department" | "managerId" | "monthlyBudget" | "heartbeat" | "runtime" | "model">>;
    }
  | { type: "terminateAgent"; id: ID }
  | { type: "addCustomSkill"; name: string; category: SkillCategory; blurb: string }
  | { type: "removeCustomSkill"; id: ID }
  | { type: "deleteTask"; id: ID }
  | { type: "deleteGoal"; id: ID }
  | { type: "toggleAutopilot" }
  | {
      type: "createCompany";
      id?: ID; // caller may supply ids so it can chain the founding run
      cosId?: ID;
      foundingTaskId?: ID;
      name: string;
      industry: string;
      mission: string;
      stage: string;
      monthlyBurnLimit: number;
      northStarLabel: string;
    }
  | { type: "applyFoundingPlan"; companyId: ID; cosId: ID; taskId: ID; plan: FoundingPlan }
  | { type: "runStarted"; run: RunRecord }
  | {
      type: "runFinished";
      runId: ID;
      ok: boolean;
      reply: string;
      durationMs: number;
      tokens: number;
      costUsd: number;
    }
  | {
      type: "requestRunApproval";
      agentId: ID;
      taskId: ID;
      amount: number;
      reason: string;
    }
  | {
      type: "applyAgentWork";
      taskId: ID;
      agentId: ID;
      reply: string;
      durationMs: number;
    }
  | { type: "kimiFlow"; patch: Partial<KimiConnection> }
  | { type: "kimiDisconnect" }
  | { type: "addToast"; toast: Toast }
  | { type: "dismissToast"; id: ID };

// The slices of State that get persisted to SQLite.
export interface PersistedSnapshot {
  companies: Record<ID, Company>;
  agents: Record<ID, Agent>;
  goals: Record<ID, Goal>;
  tasks: Record<ID, Task>;
  approvals: Record<ID, Approval>;
  runs: Record<ID, RunRecord>;
  activity: ActivityEvent[];
  customSkills: Skill[];
  activeCompanyId: ID;
  autopilot: boolean;
}
