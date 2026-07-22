// Shared local-run executor: budget gating, run records, skills mounting,
// and cost accounting in one place. Work, Kimi Space, and the autopilot
// scheduler all execute agent runs through here.

import type { Action, Agent, Company, FoundingPlan, Priority, RunRecord, RunSource, Skill, State, Task } from "./types";
import { SKILLS } from "./skills";
import { uid } from "./format";

export interface RuntimeExecuteOk {
  reply: string;
  durationMs: number;
  resumed: boolean;
  mode: string;
  tokens?: number;
  costUsd?: number;
}

// An agent that has burned through its monthly budget must get an approval
// before more spend. Returns the pending approval reason, or null when clear.
export function budgetBlockReason(agent: Agent): string | null {
  if (agent.monthlyBudget <= 0) return null;
  if (agent.spent < agent.monthlyBudget) return null;
  return `${agent.name} has spent $${agent.spent.toFixed(2)} of a $${agent.monthlyBudget.toFixed(0)} monthly budget.`;
}

export function hasPendingRunApproval(s: State, agentId: string, taskId: string): boolean {
  return Object.values(s.approvals).some(
    (a) => a.status === "pending" && a.agentId === agentId && a.taskId === taskId,
  );
}

export function isRunApproved(s: State, agentId: string, taskId: string): boolean {
  return Object.values(s.approvals).some(
    (a) => a.status === "approved" && a.agentId === agentId && a.taskId === taskId,
  );
}

// Skills the agent has installed, resolved against the registry + custom set.
export function agentSkillSpecs(agent: Agent, customSkills: Skill[]): Array<{ name: string; blurb: string }> {
  const byName = new Map<string, Skill>();
  for (const k of SKILLS) byName.set(k.name, k);
  for (const k of customSkills) byName.set(k.name, k);
  return agent.skills
    .map((name) => byName.get(name))
    .filter((k): k is Skill => Boolean(k))
    .map((k) => ({ name: k.name, blurb: k.blurb }));
}

export function buildTaskPrompt(agent: Agent, task: Task, company?: Company): string {
  const recentThread = task.thread.slice(-3).map((m) => m.body).join("\n");
  const companyLine = company
    ? `You work at ${company.name}${company.industry ? ` (${company.industry})` : ""}. Company mission: ${company.mission || "(not set)"}. `
    : "";
  return `You are ${agent.name}, ${agent.title}. ${companyLine}Work on this task in service of that mission and report in 2-4 sentences what you did and any result or blocker. Task ${task.code}: ${task.title}. Description: ${task.description || "(none)"}. Recent thread: ${recentThread || "(none)"}`;
}

function buildFoundingPrompt(company: Company): string {
  return [
    `You are Astra Vale, AI Chief of Staff at ${company.name}, a ${company.stage} ${company.industry || "startup"} company.`,
    `Mission: ${company.mission || "(the founder has not written one - infer a sensible one from the name and industry)"}.`,
    `Draft the founding operating plan. Do not use tools. Reply with ONLY a JSON object, no markdown fences, no commentary, matching exactly this shape:`,
    `{"northStar":{"label":string,"value":string},"goals":[{"title":string,"level":"company"|"team","due":string,"krs":[{"title":string,"target":number,"unit":string}]}],"tasks":[{"title":string,"description":string,"priority":"p0"|"p1"|"p2"|"p3"}],"hires":[{"name":string,"title":string,"department":"Engineering"|"Product"|"Marketing"|"Operations","skills":[string]}],"summary":string}`,
    `Constraints: 2-3 goals (first one level "company"), 1-3 krs each with numeric targets, 3-5 concrete starter tasks, 2-3 AI hires with realistic human names and 2-4 skills each, and a 2-3 sentence summary addressed to the founder.`,
  ].join(" ");
}

// Tolerant JSON extraction: models sometimes wrap JSON in fences or prose.
export function parseFoundingPlan(reply: string): FoundingPlan | null {
  const start = reply.indexOf("{");
  const end = reply.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    const raw = JSON.parse(reply.slice(start, end + 1)) as Partial<FoundingPlan>;
    if (!Array.isArray(raw.goals) || !Array.isArray(raw.tasks)) return null;
    const priorities: Priority[] = ["p0", "p1", "p2", "p3"];
    return {
      northStar:
        raw.northStar && typeof raw.northStar.label === "string"
          ? { label: raw.northStar.label, value: String(raw.northStar.value ?? "0") }
          : undefined,
      goals: raw.goals
        .filter((g) => g && typeof g.title === "string")
        .map((g) => ({
          title: g.title,
          level: g.level === "team" ? "team" as const : "company" as const,
          due: typeof g.due === "string" ? g.due : "Q4 2026",
          krs: Array.isArray(g.krs)
            ? g.krs
                .filter((kr) => kr && typeof kr.title === "string")
                .map((kr) => ({
                  title: kr.title,
                  target: typeof kr.target === "number" && kr.target > 0 ? kr.target : 100,
                  unit: typeof kr.unit === "string" ? kr.unit : "",
                }))
            : [],
        })),
      tasks: raw.tasks
        .filter((t) => t && typeof t.title === "string")
        .map((t) => ({
          title: t.title,
          description: typeof t.description === "string" ? t.description : "",
          priority: priorities.includes(t.priority as Priority) ? (t.priority as Priority) : "p2",
        })),
      hires: Array.isArray(raw.hires)
        ? raw.hires
            .filter((h) => h && typeof h.name === "string" && typeof h.title === "string")
            .map((h) => ({
              name: h.name,
              title: h.title,
              department: typeof h.department === "string" ? h.department : "Operations",
              skills: Array.isArray(h.skills) ? h.skills.filter((x): x is string => typeof x === "string") : [],
            }))
        : [],
      summary:
        typeof raw.summary === "string" && raw.summary.trim()
          ? raw.summary
          : "Founding plan drafted from the mission.",
    };
  } catch {
    return null;
  }
}

// The agent-first founding run: the Chief of Staff reads the mission and
// drafts goals, starter tasks, and hires. Chained after createCompany.
export async function executeFoundingRun(
  dispatch: React.Dispatch<Action>,
  company: Company,
  cosId: string,
  foundingTaskId: string,
): Promise<RunOutcome> {
  const run: RunRecord = {
    id: uid("run"),
    companyId: company.id,
    taskId: foundingTaskId,
    agentId: cosId,
    status: "running",
    source: "founding",
    startedAt: Date.now(),
  };
  dispatch({ type: "runStarted", run });
  const fail = (message: string): RunOutcome => {
    dispatch({
      type: "runFinished",
      runId: run.id,
      ok: false,
      reply: message,
      durationMs: 0,
      tokens: 0,
      costUsd: 0,
    });
    return { kind: "error", message };
  };
  try {
    const res = await fetch("/local-runtime/kimi/execute", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: buildFoundingPrompt(company), agentId: cosId }),
    });
    if (res.status === 409) return fail("Local runtime queue is full - retry from the founding task.");
    const data = (await res.json().catch(() => null)) as RuntimeExecuteOk | { error?: string } | null;
    if (!res.ok || !data || !("reply" in data)) {
      return fail((data && "error" in data && data.error) || `Runtime failed with status ${res.status}`);
    }
    const plan = parseFoundingPlan(data.reply);
    if (!plan) return fail("The founding reply was not valid JSON. Retry from the founding task.");
    // Close the run first (records cost/tokens on the founding task), then
    // apply the plan so goals/tasks/hires land in one dispatch.
    dispatch({
      type: "runFinished",
      runId: run.id,
      ok: true,
      reply: plan.summary,
      durationMs: data.durationMs,
      tokens: data.tokens ?? 0,
      costUsd: data.costUsd ?? 0,
    });
    dispatch({ type: "applyFoundingPlan", companyId: company.id, cosId, taskId: foundingTaskId, plan });
    return { kind: "ok", reply: plan.summary, durationMs: data.durationMs };
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Unknown runtime error");
  }
}

export type RunOutcome =
  | { kind: "ok"; reply: string; durationMs: number }
  | { kind: "busy" }
  | { kind: "needs_approval"; reason: string }
  | { kind: "error"; message: string };

// Execute one agent run end to end. Dispatches runStarted/runFinished (and
// requestRunApproval when budget-blocked) so every surface stays consistent.
export async function executeAgentRun(
  state: State,
  dispatch: React.Dispatch<Action>,
  task: Task,
  agent: Agent,
  source: RunSource,
  signal?: AbortSignal,
): Promise<RunOutcome> {
  const blocked = budgetBlockReason(agent);
  if (blocked && !isRunApproved(state, agent.id, task.id)) {
    dispatch({
      type: "requestRunApproval",
      agentId: agent.id,
      taskId: task.id,
      amount: Math.max(5, Math.round(agent.monthlyBudget * 0.1)),
      reason: blocked,
    });
    return { kind: "needs_approval", reason: blocked };
  }

  const run: RunRecord = {
    id: uid("run"),
    companyId: task.companyId,
    taskId: task.id,
    agentId: agent.id,
    status: "running",
    source,
    startedAt: Date.now(),
  };
  dispatch({ type: "runStarted", run });

  try {
    const res = await fetch("/local-runtime/kimi/execute", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        message: buildTaskPrompt(agent, task, state.companies[task.companyId]),
        agentId: agent.id,
        skills: agentSkillSpecs(agent, state.customSkills),
      }),
    });
    if (res.status === 409) {
      dispatch({
        type: "runFinished",
        runId: run.id,
        ok: false,
        reply: "Local runtime queue is full - try again shortly.",
        durationMs: 0,
        tokens: 0,
        costUsd: 0,
      });
      return { kind: "busy" };
    }
    const data = (await res.json().catch(() => null)) as RuntimeExecuteOk | { error?: string } | null;
    if (!res.ok || !data || !("reply" in data) || !data.reply.trim()) {
      const message =
        (data && "error" in data && data.error) || `Runtime failed with status ${res.status}`;
      dispatch({
        type: "runFinished",
        runId: run.id,
        ok: false,
        reply: message,
        durationMs: 0,
        tokens: 0,
        costUsd: 0,
      });
      return { kind: "error", message };
    }
    dispatch({
      type: "runFinished",
      runId: run.id,
      ok: true,
      reply: data.reply,
      durationMs: data.durationMs,
      tokens: data.tokens ?? 0,
      costUsd: data.costUsd ?? 0,
    });
    return { kind: "ok", reply: data.reply, durationMs: data.durationMs };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown runtime error";
    dispatch({
      type: "runFinished",
      runId: run.id,
      ok: false,
      reply: signal?.aborted ? "Run aborted (timeout)." : message,
      durationMs: 0,
      tokens: 0,
      costUsd: 0,
    });
    return { kind: "error", message };
  }
}
