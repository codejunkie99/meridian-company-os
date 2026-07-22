// Seeded demo world: three companies, a full org of humans + AI agents,
// goal trees, tickets, approvals, audit history, and cost ledgers.

import type {
  Agent,
  Approval,
  Company,
  Goal,
  State,
  Task,
  ActivityEvent,
  LedgerEntry,
  ThreadMsg,
  ToolCall,
} from "./types";

const NOW = Date.now();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const ago = (ms: number) => NOW - ms;

// ---- agents ---------------------------------------------------------------

function a(partial: Partial<Agent> & Pick<Agent, "id" | "name" | "title" | "department">): Agent {
  return {
    companyId: "halcyon",
    kind: "ai",
    status: "working",
    heartbeat: "every 15m",
    monthlyBudget: 400,
    spent: 0,
    successRate: 0.9,
    tasksCompleted: 12,
    avgTaskHours: 3.2,
    skills: [],
    hiredAt: "2026-05-04",
    color: "teal",
    lastHeartbeat: ago(4 * MIN),
    ...partial,
  };
}

const AGENTS: Agent[] = [
  a({
    id: "anaya", name: "Anaya Raghavan", title: "Chief Executive Officer",
    department: "Executive", kind: "human", runtime: "Human",
    status: "working", heartbeat: "on demand", monthlyBudget: 0, spent: 0,
    successRate: 1, tasksCompleted: 41, avgTaskHours: 6.5,
    skills: ["Strategy", "Fundraising", "Pricing"], hiredAt: "2026-01-12", color: "rose",
  }),
  a({
    id: "osei", name: "Osei Boateng", title: "Chief of Staff",
    department: "Executive", kind: "ai", runtime: "Claude Code", model: "claude-opus-4.7",
    managerId: "anaya", monthlyBudget: 300, spent: 187.4, successRate: 0.96,
    tasksCompleted: 58, avgTaskHours: 1.1, skills: ["Briefings", "Scheduling", "Triage", "Memo drafting"],
    hiredAt: "2026-02-02", color: "amber",
  }),
  a({
    id: "dario", name: "Dario Fuentes", title: "Chief Technology Officer",
    department: "Engineering", kind: "ai", runtime: "Codex", model: "gpt-5.5",
    managerId: "anaya", monthlyBudget: 900, spent: 612.9, successRate: 0.93,
    tasksCompleted: 87, avgTaskHours: 2.4,
    skills: ["Architecture", "Code review", "Delegation", "Incident response"],
    hiredAt: "2026-02-02", color: "blue",
  }),
  a({
    id: "ingrid", name: "Ingrid Halvorsen", title: "Staff Engineer, Platform",
    department: "Engineering", kind: "ai", runtime: "Codex", model: "gpt-5.5",
    managerId: "dario", monthlyBudget: 700, spent: 486.2, successRate: 0.91,
    tasksCompleted: 64, avgTaskHours: 3.8,
    skills: ["TypeScript", "Postgres", "Sync engine", "Performance"],
    hiredAt: "2026-02-09", color: "teal",
  }),
  a({
    id: "theo", name: "Theo Marchetti", title: "Product Engineer",
    department: "Engineering", kind: "ai", runtime: "Claude Code", model: "claude-opus-4.7",
    managerId: "dario", monthlyBudget: 650, spent: 341.7, successRate: 0.88,
    tasksCompleted: 49, avgTaskHours: 4.1, status: "blocked",
    skills: ["React", "Editor", "Offline-first", "Mobile"],
    hiredAt: "2026-03-02", color: "violet",
  }),
  a({
    id: "priya", name: "Priya Nandakumar", title: "ML Engineer, Retrieval",
    department: "Engineering", kind: "ai", runtime: "OpenClaw", model: "mixture",
    managerId: "dario", monthlyBudget: 800, spent: 799.1, successRate: 0.86,
    tasksCompleted: 37, avgTaskHours: 5.6,
    skills: ["Embeddings", "Reranking", "Evals", "Vector search"],
    hiredAt: "2026-03-16", color: "green",
  }),
  a({
    id: "yusuf", name: "Yusuf Adeyemi", title: "QA & Reliability Engineer",
    department: "Engineering", kind: "ai", runtime: "Bash", model: "scripts",
    managerId: "dario", monthlyBudget: 250, spent: 88.3, successRate: 0.98,
    tasksCompleted: 112, avgTaskHours: 0.7, heartbeat: "every 5m",
    skills: ["E2E tests", "Load tests", "Chaos drills", "Alerting"],
    hiredAt: "2026-02-23", color: "orange",
  }),
  a({
    id: "leonie", name: "Leonie Barth", title: "Design Lead",
    department: "Design", kind: "ai", runtime: "Cursor", model: "claude-opus-4.7",
    managerId: "anaya", monthlyBudget: 450, spent: 212.6, successRate: 0.94,
    tasksCompleted: 33, avgTaskHours: 2.9,
    skills: ["Design systems", "Prototyping", "Motion", "Brand"],
    hiredAt: "2026-03-09", color: "pink",
  }),
  a({
    id: "kofi", name: "Kofi Mensah", title: "Content & Growth Lead",
    department: "Growth", kind: "ai", runtime: "Claude Code", model: "claude-opus-4.7",
    managerId: "anaya", monthlyBudget: 500, spent: 402.2, successRate: 0.84,
    tasksCompleted: 45, avgTaskHours: 1.9, heartbeat: "every 30m",
    skills: ["SEO", "Longform", "Launches", "Newsletters"],
    hiredAt: "2026-03-23", color: "lime",
  }),
  a({
    id: "bea", name: "Bea Kowalczyk", title: "Lifecycle Marketing",
    department: "Growth", kind: "ai", runtime: "HTTP", model: "webhook",
    managerId: "kofi", monthlyBudget: 250, spent: 96.4, successRate: 0.9,
    tasksCompleted: 28, avgTaskHours: 1.2, status: "idle",
    skills: ["Email flows", "Onboarding", "Churn saves", "A/B tests"],
    hiredAt: "2026-04-13", color: "cyan",
  }),
  a({
    id: "soren", name: "Soren Lindahl", title: "Finance Operations",
    department: "Operations", kind: "ai", runtime: "Codex", model: "gpt-5.4-mini",
    managerId: "anaya", monthlyBudget: 200, spent: 54.9, successRate: 0.99,
    tasksCompleted: 76, avgTaskHours: 0.4, heartbeat: "every 1h",
    skills: ["Bookkeeping", "Forecasting", "Invoices", "Budgets"],
    hiredAt: "2026-02-16", color: "stone",
  }),
  a({
    id: "greta", name: "Greta Weiss", title: "People & Governance",
    department: "Operations", kind: "human", runtime: "Human",
    managerId: "anaya", status: "idle", heartbeat: "weekly", monthlyBudget: 0,
    spent: 0, successRate: 1, tasksCompleted: 19, avgTaskHours: 2.2,
    skills: ["Policy", "Hiring", "Compliance"], hiredAt: "2026-04-01", color: "indigo",
  }),
  a({
    id: "mateo", name: "Mateo Vidal", title: "Support Lead",
    department: "Support", kind: "ai", runtime: "OpenClaw", model: "mixture",
    managerId: "anaya", monthlyBudget: 350, spent: 261.8, successRate: 0.92,
    tasksCompleted: 203, avgTaskHours: 0.3, heartbeat: "every 10m",
    skills: ["Ticket triage", "Macros", "Escalation", "CSAT"],
    hiredAt: "2026-03-30", color: "yellow",
  }),
  a({
    id: "hana", name: "Hana Ishikawa", title: "Research Analyst",
    department: "Growth", kind: "ai", runtime: "Claude Code", model: "claude-opus-4.7",
    managerId: "kofi", monthlyBudget: 300, spent: 143.5, successRate: 0.89,
    tasksCompleted: 22, avgTaskHours: 3.4, status: "paused",
    skills: ["Competitor intel", "Surveys", "Market maps"],
    hiredAt: "2026-05-18", color: "sky",
  }),
  a({
    id: "juno", name: "Juno Park", title: "Forward Deployed Engineer",
    department: "Engineering", kind: "ai", runtime: "Kimi Code", model: "k3",
    managerId: "dario", monthlyBudget: 550, spent: 219.4, successRate: 0.91,
    tasksCompleted: 31, avgTaskHours: 2.1, heartbeat: "every 15m",
    skills: ["Superpowers", "Context7", "Webapp Testing", "Claude-Mem"],
    hiredAt: "2026-06-08", color: "green",
  }),
  a({
    id: "nico", name: "Nico Ferreira", title: "Growth Automation",
    department: "Growth", kind: "ai", runtime: "Kimi Code", model: "kimi-for-coding-highspeed",
    managerId: "kofi", monthlyBudget: 350, spent: 122.7, successRate: 0.87,
    tasksCompleted: 26, avgTaskHours: 1.4, heartbeat: "every 20m",
    skills: ["Copywriting", "SEO Audit", "Post Writer", "Content Calendar"],
    hiredAt: "2026-06-22", color: "orange",
  }),
];

// ---- goals ----------------------------------------------------------------

function g(partial: Partial<Goal> & Pick<Goal, "id" | "title" | "level" | "ownerId">): Goal {
  return { companyId: "halcyon", due: "Q3 2026", krs: [], ...partial };
}

const GOALS: Goal[] = [
  g({
    id: "g-mission", title: "Become the default AI notebook for people who think for a living",
    level: "mission", ownerId: "anaya", due: "2028",
  }),
  g({
    id: "g-mrr", title: "Reach $1M MRR", level: "company", parentId: "g-mission",
    ownerId: "anaya", due: "Q2 2027",
    krs: [
      { id: "kr1", title: "Monthly recurring revenue", target: 1_000_000, current: 184_200, unit: "$" },
      { id: "kr2", title: "Paying workspaces", target: 9000, current: 4_318, unit: "" },
      { id: "kr3", title: "Net revenue retention", target: 1.2, current: 1.09, unit: "%" },
    ],
  }),
  g({
    id: "g-retention", title: "Best-in-class retention", level: "company", parentId: "g-mission",
    ownerId: "dario", due: "Q4 2026",
    krs: [
      { id: "kr4", title: "Week-4 retention", target: 0.62, current: 0.47, unit: "%" },
      { id: "kr5", title: "Sync failure rate", target: 0.001, current: 0.006, unit: "%" },
    ],
  }),
  g({
    id: "g-brand", title: "Own the thinking-tools conversation", level: "company",
    parentId: "g-mission", ownerId: "kofi", due: "Q4 2026",
    krs: [
      { id: "kr6", title: "Organic signups / week", target: 3200, current: 1_846, unit: "" },
      { id: "kr7", title: "Share of voice", target: 0.3, current: 0.17, unit: "%" },
    ],
  }),
  g({
    id: "g-sync", title: "Ship conflict-free sync v2", level: "team", parentId: "g-retention",
    ownerId: "ingrid", due: "Aug 2026",
    krs: [{ id: "kr8", title: "Beta cohorts migrated", target: 12, current: 5, unit: "" }],
  }),
  g({
    id: "g-recall", title: "Recall quality users can feel", level: "team", parentId: "g-retention",
    ownerId: "priya", due: "Sep 2026",
    krs: [{ id: "kr9", title: "Recall@10 on golden set", target: 0.94, current: 0.871, unit: "%" }],
  }),
  g({
    id: "g-launch", title: "Launch the teams plan", level: "team", parentId: "g-mrr",
    ownerId: "leonie", due: "Sep 2026",
    krs: [{ id: "kr10", title: "Design milestones complete", target: 8, current: 6, unit: "" }],
  }),
];

// ---- tasks ----------------------------------------------------------------

let msgN = 0;
function tm(authorId: string, hoursAgo: number, body: string): ThreadMsg {
  msgN += 1;
  return { id: `m${msgN}`, authorId, ts: ago(hoursAgo * HOUR), body };
}
let tcN = 0;
function tc(hoursAgo: number, tool: string, summary: string, ok = true): ToolCall {
  tcN += 1;
  return { id: `t${tcN}`, ts: ago(hoursAgo * HOUR), tool, summary, ok };
}

let taskN = 0;
function t(
  partial: Partial<Task> & Pick<Task, "title" | "status" | "assigneeId">,
): Task {
  taskN += 1;
  return {
    id: `task-${taskN}`,
    companyId: "halcyon",
    code: `HAL-${1040 + taskN}`,
    description: "",
    priority: "p2",
    createdAt: ago(3 * DAY),
    updatedAt: ago(2 * HOUR),
    cost: 0,
    tokens: 0,
    progress: 0,
    thread: [],
    toolCalls: [],
    ...partial,
  };
}

const TASKS: Task[] = [
  t({
    title: "CRDT merge: resolve tombstone GC edge case", status: "in_progress",
    assigneeId: "ingrid", delegatedBy: "dario", goalId: "g-sync", priority: "p0",
    description: "Tombstone GC is dropping deltas for notes edited offline > 30 days. Repro in sync-engine/test/gc_long_offline.spec.ts. Fix must not regress merge latency p95.",
    progress: 0.62, cost: 84.12, tokens: 1_940_000, dueAt: NOW + 26 * HOUR,
    thread: [
      tm("dario", 30, "This is the last blocker for cohort 6 migration. Root-cause before you patch, please."),
      tm("ingrid", 22, "Repro confirmed. GC horizon is computed from device clock, not lamport clock. Drafting fix."),
      tm("ingrid", 3, "Fix branch up: sync/gc-lamport-horizon. p95 merge latency unchanged (41ms -> 39ms). Requesting review."),
    ],
    toolCalls: [
      tc(22, "shell", "vitest run sync-engine/test/gc_long_offline.spec.ts (failed: 2 assertions)"),
      tc(9, "file_write", "sync/engine/gc.ts: horizon now derived from lamport clock"),
      tc(3, "shell", "pnpm bench:merge -> p95 39ms (baseline 41ms)"),
    ],
  }),
  t({
    title: "Recall eval: reranker regression on long threads", status: "in_progress",
    assigneeId: "priya", delegatedBy: "dario", goalId: "g-recall", priority: "p1",
    progress: 0.44, cost: 121.7, tokens: 3_120_000,
    description: "Recall@10 dropped 0.91 -> 0.871 after switching to bge-reranker-v3. Isolate whether the drop is thread-length correlated.",
    thread: [
      tm("priya", 16, "Regression is real and length-correlated: threads > 8k tokens lose 6.2 points. Chunk-overlap change is the suspect."),
    ],
    toolCalls: [tc(16, "shell", "python evals/run_recall.py --golden v9 --slice length")],
  }),
  t({
    title: "Teams plan: shared spaces empty states", status: "in_review",
    assigneeId: "leonie", goalId: "g-launch", priority: "p1",
    progress: 0.95, cost: 38.4, tokens: 812_000,
    description: "Empty states for shared spaces, member lists, and invite flows. Must match the new token system.",
    thread: [tm("leonie", 5, "Pushed 9 frames to review. Invite flow copy trimmed per Anaya's note.")],
    toolCalls: [tc(5, "file_write", "design/teams-empty-states.fig exports -> ui/assets")],
  }),
  t({
    title: "Mobile editor: cursor jump on hardware keyboard", status: "blocked",
    assigneeId: "theo", goalId: "g-retention", priority: "p1",
    progress: 0.3, cost: 52.9, tokens: 1_180_000, dueAt: NOW + 3 * DAY,
    description: "Cursor teleports to document start when a hardware keyboard connects mid-edit. Needs the selection-restore patch from platform.",
    thread: [
      tm("theo", 28, "Blocked on HAL-1041 platform selection API. Workaround breaks undo stack."),
      tm("dario", 26, "Ingrid is on the dependency. Hold until her GC fix lands, then rebase."),
    ],
    toolCalls: [tc(28, "shell", "xcodebuild test -scheme EditorMobile (2 failures)")],
  }),
  t({
    title: "Chaos drill: kill primary during write storm", status: "done",
    assigneeId: "yusuf", goalId: "g-retention", priority: "p2",
    progress: 1, cost: 11.2, tokens: 210_000,
    description: "Weekly failover drill. Verify no acknowledged writes are lost when the primary drops mid-storm.",
    thread: [tm("yusuf", 40, "Drill passed. 0 acknowledged writes lost, failover 8.2s (SLO 10s).")],
    toolCalls: [tc(40, "shell", "./chaos/kill-primary.sh --write-rate 2k/s")],
  }),
  t({
    title: "Pricing page: teams tier experiment copy", status: "in_progress",
    assigneeId: "kofi", goalId: "g-mrr", priority: "p1",
    progress: 0.55, cost: 21.8, tokens: 480_000,
    description: "Variant B: anchor teams plan against the cost of a lost meeting, not seats. Draft, review with Anaya, ship behind flag.",
    thread: [tm("kofi", 7, "Variant B drafted. CTR on current page is 2.9%; need > 3.6% to call it.")],
    toolCalls: [tc(7, "web_search", "Pulled 6 competitor pricing pages for anchor patterns")],
  }),
  t({
    title: "Churn-save flow: annual downgrade offer", status: "todo",
    assigneeId: "bea", delegatedBy: "kofi", goalId: "g-mrr", priority: "p2",
    progress: 0.1, cost: 3.1, tokens: 68_000,
    description: "When annual users hit cancel, offer 2 months free before the downgrade screen. Measure save rate vs control.",
  }),
  t({
    title: "Competitor teardown: Notion Q3 AI releases", status: "backlog",
    assigneeId: "hana", goalId: "g-brand", priority: "p3",
    description: "Map Notion's Q3 AI surface area against our recall and sync story. Output: 1-page brief for Anaya.",
  }),
  t({
    title: "Support macro: sync conflict explanation v3", status: "done",
    assigneeId: "mateo", priority: "p3", progress: 1, cost: 2.4, tokens: 41_000,
    description: "Rewrite the sync-conflict macro in plain language. Target: cut follow-up replies by 30%.",
    thread: [tm("mateo", 52, "Macro live. Follow-up rate down from 41% to 26% in the first week.")],
  }),
  t({
    title: "Q3 board pack: metrics one-pager", status: "todo",
    assigneeId: "osei", delegatedBy: "anaya", priority: "p2",
    description: "Assemble the Q3 board metrics one-pager: MRR bridge, retention cohorts, burn multiple, hiring plan.",
  }),
  t({
    title: "Invoice reconciliation: June", status: "done",
    assigneeId: "soren", priority: "p3", progress: 1, cost: 1.9, tokens: 30_000,
    description: "Reconcile June Stripe payouts against ledger. Flag discrepancies > $50.",
  }),
  t({
    title: "Embed block: PDF inline preview", status: "in_progress",
    assigneeId: "theo", goalId: "g-launch", priority: "p2",
    progress: 0.7, cost: 44.6, tokens: 990_000,
    description: "Render first-page PDF previews inline in notes. Lazy-load the renderer, cap at 25MB files.",
    thread: [tm("theo", 9, "Renderer lazy-loads at 61kb gzipped. Preview paints in ~180ms on M2.")],
  }),
  t({
    title: "Golden set v10: add multilingual threads", status: "todo",
    assigneeId: "priya", goalId: "g-recall", priority: "p2",
    description: "Extend the recall golden set with 400 multilingual threads (DE, FR, JA) before the next reranker swap.",
  }),
  t({
    title: "Newsletter: 'The Second Brain Trap' issue", status: "in_review",
    assigneeId: "kofi", goalId: "g-brand", priority: "p2",
    progress: 0.9, cost: 12.6, tokens: 260_000,
    description: "Longform issue arguing capture tools fail at retrieval. CTA to recall demo.",
  }),
  t({
    title: "Alerting: pager fatigue audit", status: "backlog",
    assigneeId: "yusuf", priority: "p3",
    description: "Pages per week crept from 3 to 9. Audit rules and propose a noise budget.",
  }),
];

// ---- approvals -------------------------------------------------------------

let apN = 0;
function ap(partial: Partial<Approval> & Pick<Approval, "type" | "title" | "requestedBy">): Approval {
  apN += 1;
  return {
    id: `ap-${apN}`,
    companyId: "halcyon",
    rationale: "",
    status: "pending",
    createdAt: ago(6 * HOUR),
    checks: [],
    ...partial,
  };
}

const APPROVALS: Approval[] = [
  ap({
    type: "spend", title: "Raise Priya's monthly budget $800 -> $1,100",
    requestedBy: "dario", amount: 1100, createdAt: ago(2 * HOUR),
    rationale: "Reranker evals are compute-heavy and she is at 99.9% of budget with 11 days left. The recall goal slips ~3 weeks if we wait.",
    checks: [
      { name: "Within department envelope", passed: false, detail: "Engineering would move to 104% of $4,800" },
      { name: "Goal-linked", passed: true, detail: "Ties to KR: Recall@10 >= 0.94" },
      { name: "Positive ROI case", passed: true, detail: "Churn model estimates 1.8x payback" },
    ],
  }),
  ap({
    type: "hire", title: "Hire 'Clipwright' — video shorts agent (HTTP runtime)",
    requestedBy: "kofi", amount: 220, createdAt: ago(9 * HOUR),
    rationale: "Shorts drive 38% of competitor signups. Clipwright cuts launch clips from longform automatically at $220/mo.",
    checks: [
      { name: "Budget available", passed: true, detail: "Growth envelope has $612 headroom" },
      { name: "Job description attached", passed: true, detail: "jd/clipwright.md" },
      { name: "30-day success criteria", passed: false, detail: "Missing measurable kill criteria" },
    ],
  }),
  ap({
    type: "override", title: "Ship sync v2 to cohort 6 without the GC fix",
    requestedBy: "mateo", createdAt: ago(14 * HOUR),
    rationale: "47 beta users are hitting the tombstone bug weekly. Shipping now fixes 40 of them but risks the long-offline cohort.",
    checks: [
      { name: "Risk acknowledged by owner", passed: true, detail: "Signed off by Mateo" },
      { name: "Rollback plan", passed: false, detail: "No rollback runbook attached" },
      { name: "CTO counter-sign", passed: false, detail: "Dario has not responded" },
    ],
    diff: [
      { label: "cohort_6.channel", before: "stable", after: "beta-with-known-gc-bug" },
    ],
  }),
  ap({
    type: "publish", title: "Publish 'Second Brain Trap' to the blog + X",
    requestedBy: "kofi", createdAt: ago(20 * HOUR),
    rationale: "Final draft reviewed. Claims about competitor recall numbers are sourced in footnotes 3 and 4.",
    checks: [
      { name: "Claims sourced", passed: true, detail: "2 external citations attached" },
      { name: "Brand voice lint", passed: true, detail: "0 violations" },
    ],
  }),
  ap({
    type: "terminate", title: "Pause Hana (Research) until Q4 planning",
    requestedBy: "osei", createdAt: ago(2 * DAY),
    rationale: "Research queue is empty until Q4 planning starts. Pausing saves $300/mo; all context is preserved for resume.",
    checks: [
      { name: "No in-flight tasks", passed: true, detail: "0 active assignments" },
      { name: "Context archived", passed: true, detail: "Snapshot saved to memory vault" },
    ],
  }),
  ap({
    type: "spend", title: "June overage: Mateo support burst (+$61.80)",
    requestedBy: "soren", amount: 61.8, status: "approved", createdAt: ago(3 * DAY),
    decidedAt: ago(3 * DAY + 2 * HOUR), decidedBy: "Anaya Raghavan",
    rationale: "Support volume spiked 2.1x during the sync incident week.",
    checks: [{ name: "Incident-linked", passed: true, detail: "INC-2218" }],
  }),
  ap({
    type: "hire", title: "Hire second QA runner for load tests",
    requestedBy: "yusuf", amount: 180, status: "rejected", createdAt: ago(5 * DAY),
    decidedAt: ago(5 * DAY + 5 * HOUR), decidedBy: "Anaya Raghavan",
    rationale: "Load test queue depth exceeded 40min twice last week.",
    checks: [{ name: "Budget available", passed: false, detail: "Engineering at 96% of envelope" }],
  }),
];

// ---- activity --------------------------------------------------------------

let evN = 0;
function ev(
  hoursAgo: number, actorId: string, kind: ActivityEvent["kind"], message: string,
  extra?: Partial<ActivityEvent>,
): ActivityEvent {
  evN += 1;
  return { id: `ev-${evN}`, companyId: "halcyon", ts: ago(hoursAgo * HOUR), actorId, kind, message, ...extra };
}

const ACTIVITY: ActivityEvent[] = [
  ev(0.1, "ingrid", "heartbeat", "Heartbeat: reviewing GC fix benchmarks", { taskId: "task-1" }),
  ev(0.4, "mateo", "heartbeat", "Heartbeat: triaged 6 support conversations"),
  ev(0.6, "yusuf", "system", "Nightly E2E suite green (412 tests, 3m 12s)"),
  ev(1.2, "kofi", "task", "Updated pricing experiment variant B copy", { taskId: "task-6" }),
  ev(2.0, "dario", "approval", "Requested budget raise for retrieval evals", { amount: 1100 }),
  ev(2.5, "priya", "spend", "Eval run consumed 412k tokens", { amount: 9.31 }),
  ev(3.1, "ingrid", "task", "Pushed branch sync/gc-lamport-horizon", { taskId: "task-1" }),
  ev(4.8, "leonie", "task", "Submitted teams empty states for review", { taskId: "task-3" }),
  ev(5.5, "soren", "spend", "Logged June cloud invoice: $2,314.09", { amount: 2314.09 }),
  ev(6.2, "osei", "governance", "Weekly exec brief delivered to Anaya"),
  ev(8.0, "theo", "heartbeat", "Heartbeat: PDF preview lazy-load landed", { taskId: "task-12" }),
  ev(9.1, "kofi", "approval", "Requested hire: Clipwright video agent"),
  ev(11.0, "mateo", "delegation", "Escalated sync-bug cluster to Dario", { taskId: "task-1" }),
  ev(14.0, "mateo", "approval", "Requested override: ship cohort 6 early"),
  ev(16.5, "priya", "task", "Confirmed reranker regression is length-correlated", { taskId: "task-2" }),
  ev(20.0, "kofi", "approval", "Requested publish: Second Brain Trap"),
  ev(26.0, "dario", "delegation", "Assigned selection-API dependency to Ingrid", { taskId: "task-4" }),
  ev(30.0, "dario", "task", "Flagged HAL-1041 as cohort-6 blocker", { taskId: "task-1" }),
  ev(40.0, "yusuf", "system", "Chaos drill passed: 0 writes lost, failover 8.2s"),
  ev(48.0, "osei", "governance", "Proposed pausing Hana until Q4 planning"),
];

// ---- companies + ledgers ----------------------------------------------------

function makeLedger(agentIds: string[], seed: number, scale: number): LedgerEntry[] {
  const entries: LedgerEntry[] = [];
  let s = seed;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let day = 20; day >= 0; day--) {
    const n = 2 + Math.floor(rand() * 4);
    for (let i = 0; i < n; i++) {
      const agentId = agentIds[Math.floor(rand() * agentIds.length)];
      const tokens = Math.floor(40_000 + rand() * 900_000);
      entries.push({
        id: `led-${seed}-${day}-${i}`,
        ts: ago(day * DAY + rand() * 14 * HOUR),
        agentId,
        tokens,
        cost: (tokens / 1_000_000) * scale * (0.8 + rand() * 0.6),
        model: rand() > 0.5 ? "gpt-5.5" : "claude-opus-4.7",
      });
    }
  }
  return entries.sort((x, y) => x.ts - y.ts);
}

const halcyonAgents = AGENTS.map((x) => x.id);

const COMPANIES: Company[] = [
  {
    id: "halcyon",
    name: "Halcyon",
    industry: "AI note-taking",
    stage: "Series A",
    mission: "Become the default AI notebook for people who think for a living.",
    northStar: { label: "Weekly active recallers", value: "38,412", delta: "+6.4% WoW", up: true },
    monthlyBurnLimit: 8200,
    budgets: [
      { department: "Engineering", limit: 4800, spent: 4129 },
      { department: "Growth", limit: 1400, spent: 788 },
      { department: "Design", limit: 900, spent: 213 },
      { department: "Support", limit: 700, spent: 262 },
      { department: "Operations", limit: 400, spent: 55 },
    ],
    ledger: makeLedger(halcyonAgents, 7, 9.0),
  },
  {
    id: "vantage",
    name: "Vantage Freight",
    industry: "Logistics autopilot",
    stage: "Seed",
    mission: "Dispatch itself: autonomous freight coordination for mid-market carriers.",
    northStar: { label: "Loads auto-dispatched / wk", value: "1,204", delta: "+11.8% WoW", up: true },
    monthlyBurnLimit: 3000,
    budgets: [
      { department: "Engineering", limit: 2000, spent: 1431 },
      { department: "Operations", limit: 600, spent: 322 },
      { department: "Sales", limit: 400, spent: 118 },
    ],
    ledger: [],
  },
  {
    id: "stillwater",
    name: "Stillwater Bio",
    industry: "Research automation",
    stage: "Pre-seed",
    mission: "Compress literature review from weeks to hours for wet-lab teams.",
    northStar: { label: "Reviews delivered", value: "213", delta: "-2.1% WoW", up: false },
    monthlyBurnLimit: 1500,
    budgets: [
      { department: "Research", limit: 1000, spent: 640 },
      { department: "Ops", limit: 500, spent: 141 },
    ],
    ledger: [],
  },
];

// ---- seed state --------------------------------------------------------------

export function seedState(): State {
  const agents: State["agents"] = {};
  for (const x of AGENTS) agents[x.id] = x;
  const goals: State["goals"] = {};
  for (const x of GOALS) goals[x.id] = x;
  const tasks: State["tasks"] = {};
  for (const x of TASKS) tasks[x.id] = x;
  const approvals: State["approvals"] = {};
  for (const x of APPROVALS) approvals[x.id] = x;
  const companies: State["companies"] = {};
  for (const x of COMPANIES) companies[x.id] = x;

  // A small bench of agents for the other two companies so portfolio math works.
  const bench: Agent[] = [
    a({ id: "v-ceo", companyId: "vantage", name: "Mireille Fontaine", title: "Chief Executive", department: "Executive", kind: "human", runtime: "Human", monthlyBudget: 0, spent: 0, color: "rose" }),
    a({ id: "v-disp", companyId: "vantage", name: "Casimir Novak", title: "Dispatch Autopilot", department: "Engineering", runtime: "OpenClaw", model: "mixture", managerId: "v-ceo", monthlyBudget: 1200, spent: 1004.2, color: "blue" }),
    a({ id: "v-ops", companyId: "vantage", name: "Renata Duarte", title: "Carrier Ops", department: "Operations", runtime: "Claude Code", model: "claude-opus-4.7", managerId: "v-ceo", monthlyBudget: 500, spent: 322.0, color: "teal", status: "idle" }),
    a({ id: "s-ceo", companyId: "stillwater", name: "Tomasz Wozniak", title: "Founder", department: "Executive", kind: "human", runtime: "Human", monthlyBudget: 0, spent: 0, color: "rose" }),
    a({ id: "s-lit", companyId: "stillwater", name: "Elowen Marsh", title: "Literature Engine", department: "Research", runtime: "Codex", model: "gpt-5.5", managerId: "s-ceo", monthlyBudget: 900, spent: 640.4, color: "violet" }),
  ];
  for (const x of bench) agents[x.id] = x;

  return {
    companies,
    agents,
    goals,
    tasks,
    approvals,
    runs: {},
    activity: ACTIVITY,
    customSkills: [],
    activeCompanyId: "halcyon",
    view: "command",
    paletteOpen: false,
    simRunning: true,
    autopilot: false,
    clock: NOW,
    toasts: [],
    kimi: { status: "disconnected" },
    hydrated: false,
  };
}
