import { Send, Sparkles, SquareTerminal } from "lucide-react";
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { Avatar, Badge, Empty, StatusBadge } from "../components/primitives";
import { KimiConnect } from "../components/KimiConnect";
import { fmtMoneyExact, fmtNum } from "../lib/format";
import {
  companyAgents,
  companyApprovals,
  companyGoals,
  companyTasks,
  useStore,
} from "../lib/store";
import { executeAgentRun } from "../lib/runtime";
import { SKILLS } from "../lib/skills";
import type { Agent, Goal, Priority, Skill, State, Task, TaskStatus } from "../lib/types";
import "./space.css";

type ChatRole = "user" | "agent";

interface ChatAction {
  label: string;
  run: () => void;
}

interface ChatMessage {
  id: string;
  role: ChatRole;
  body: string;
  trace?: string[];
  actions?: ChatAction[];
}

interface WorkingState {
  agentId: string;
  steps: string[];
  index: number;
}

interface IntentContext {
  state: State;
  agent: Agent;
  agents: Agent[];
  tasks: Task[];
  goals: Goal[];
  skills: Skill[];
  openTaskByCode: (code: string) => void;
}

interface IntentReply {
  body: string;
  trace?: string[];
  actions?: ChatAction[];
}

interface LocalKimiResponse {
  reply?: string;
  durationMs?: number;
  resumed?: boolean;
  mode?: string;
  error?: string;
  trace?: string[];
}

const TRACE_STEPS = [
  "memory: reading company context",
  "planner: resolving intent",
  "shell: dispatching action",
];

const HELP_LINES = [
  "create task: refresh onboarding emails, assign to Bea, p1",
  "assign HAL-1042 to Ingrid",
  "move HAL-1042 to review",
  "run HAL-1041",
  "install Context7 on Juno",
  "budget report",
];

const STATUS_LABEL: Record<TaskStatus, string> = {
  backlog: "backlog",
  todo: "todo",
  in_progress: "in progress",
  in_review: "review",
  blocked: "blocked",
  done: "done",
};

const STATUS_ALIASES: { pattern: RegExp; status: TaskStatus }[] = [
  { pattern: /\b(done|finished|complete|completed|closed)\b/i, status: "done" },
  { pattern: /\b(in\s*review|review|reviewing|qa)\b/i, status: "in_review" },
  { pattern: /\b(blocked|stuck|stalled)\b/i, status: "blocked" },
  { pattern: /\b(in\s*progress|progress|doing|started|active)\b/i, status: "in_progress" },
  { pattern: /\b(to\s*do|todo|queued|ready)\b/i, status: "todo" },
  { pattern: /\b(backlog|icebox)\b/i, status: "backlog" },
];

let messageCounter = 0;

function localId(prefix: string) {
  messageCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${messageCounter.toString(36)}`;
}

function firstName(name: string) {
  return name.split(" ")[0] ?? name;
}

function normalize(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function scoreNeedle(needle: string, haystack: string) {
  const n = normalize(needle);
  const h = normalize(haystack);
  if (!n || !h) return 0;
  if (h === n) return 100;
  if (h.startsWith(n)) return 82;
  if (h.includes(n)) return 72;
  const parts = n.split(" ").filter(Boolean);
  return parts.reduce((score, part) => score + (h.includes(part) ? 18 : 0), 0);
}

function closest<T>(needle: string, items: T[], label: (item: T) => string, count = 3): T[] {
  return items
    .map((item) => ({ item, score: scoreNeedle(needle, label(item)) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .map((x) => x.item);
}

function bestMatch<T>(needle: string, items: T[], label: (item: T) => string): T | undefined {
  const [match] = closest(needle, items, label, 1);
  return match && scoreNeedle(needle, label(match)) >= 18 ? match : undefined;
}

function matchAgent(name: string, agents: Agent[]) {
  return bestMatch(name, agents, (agent) => `${agent.name} ${agent.title} ${agent.id}`);
}

function matchGoal(fragment: string, goals: Goal[]) {
  return bestMatch(fragment, goals, (goal) => goal.title);
}

function matchTaskCode(code: string, tasks: Task[]) {
  const wanted = code.toUpperCase();
  return tasks.find((task) => task.code.toUpperCase() === wanted);
}

function parseRunTask(text: string) {
  const match = text.match(/\b(?:run|work\s+on|execute)\s+(HAL-\d+)\b/i);
  return match?.[1]?.toUpperCase();
}

function closestNames<T>(needle: string, items: T[], label: (item: T) => string) {
  const names = closest(needle, items, label).map(label);
  return names.length > 0 ? names.join(", ") : "no close matches";
}

function closestTaskCodes(code: string, tasks: Task[]) {
  const wanted = parseInt(code.split("-")[1] ?? "", 10);
  const candidates = Number.isFinite(wanted)
    ? [...tasks].sort((a, b) => {
        const aNum = parseInt(a.code.split("-")[1] ?? "0", 10);
        const bNum = parseInt(b.code.split("-")[1] ?? "0", 10);
        return Math.abs(aNum - wanted) - Math.abs(bNum - wanted);
      })
    : closest(code, tasks, (task) => task.code);
  const codes = candidates.slice(0, 3).map((task) => task.code);
  return codes.length > 0 ? codes.join(", ") : "no task codes loaded";
}

function stripClause(source: string, match: RegExpMatchArray | null) {
  if (!match || match.index === undefined) return source;
  return `${source.slice(0, match.index)} ${source.slice(match.index + match[0].length)}`;
}

function parseCreate(text: string) {
  const match = text.match(/\b(?:create|add|new)\s+(?:a\s+|new\s+)?task\b[:\s-]*(.+)$/i);
  if (!match) return undefined;

  let remainder = match[1].trim();
  const priorityMatch = remainder.match(/\b(p[0-3])\b/i);
  const assignMatch = remainder.match(
    /\bassign(?:ed)?(?:\s+it)?\s+to\s+([a-z][a-z\s.'-]*?)(?=,|\s+p[0-3]\b|\s+for\s+goal\b|$)/i,
  );
  const goalMatch = remainder.match(/\bfor\s+goal\s+(.+?)(?=,|\s+p[0-3]\b|\s+assign(?:ed)?\b|$)/i);

  remainder = stripClause(remainder, assignMatch);
  remainder = stripClause(remainder, goalMatch);
  remainder = priorityMatch ? remainder.replace(priorityMatch[0], " ") : remainder;
  const title = remainder
    .replace(/^[:\s,-]+|[:\s,-]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return {
    title,
    assigneeName: assignMatch?.[1]?.trim(),
    goalFragment: goalMatch?.[1]?.trim(),
    priority: priorityMatch?.[1]?.toLowerCase() as Priority | undefined,
  };
}

function parseStatus(text: string): TaskStatus | undefined {
  return STATUS_ALIASES.find(({ pattern }) => pattern.test(text))?.status;
}

function formatLines(lines: string[]) {
  return lines.join("\n");
}

function createGreeting(agent: Agent): ChatMessage {
  const caps =
    agent.runtime === "Kimi Code"
      ? "I can create and assign work, move tickets, install skills, and report budget or operating status."
      : "I can delegate tasks, summarize company state, update work status, and manage agent skills.";

  return {
    id: localId("agent"),
    role: "agent",
    body: `Hi, I am ${agent.name}. ${agent.title}. ${caps}`,
  };
}

function createTaskReply(input: string, ctx: IntentContext): IntentReply | undefined {
  const parsed = parseCreate(input);
  if (!parsed) return undefined;
  if (!parsed.title) {
    return {
      body: "I can create that, but I need a task title first.",
      trace: ["createTask -> missing title"],
    };
  }

  const assignee = parsed.assigneeName ? matchAgent(parsed.assigneeName, ctx.agents) : ctx.agent;
  if (parsed.assigneeName && !assignee) {
    return {
      body: `I could not find an agent named "${parsed.assigneeName}". Closest matches: ${closestNames(parsed.assigneeName, ctx.agents, (agent) => agent.name)}.`,
      trace: ["createTask -> unresolved assignee"],
    };
  }

  const goal = parsed.goalFragment ? matchGoal(parsed.goalFragment, ctx.goals) : undefined;
  if (parsed.goalFragment && !goal) {
    return {
      body: `I could not find a goal matching "${parsed.goalFragment}". Closest matches: ${closestNames(parsed.goalFragment, ctx.goals, (item) => item.title)}.`,
      trace: ["createTask -> unresolved goal"],
    };
  }

  const existingCodes = ctx.tasks.map((task) => parseInt(task.code.split("-")[1] ?? "0", 10));
  const nextCode = `HAL-${Math.max(...existingCodes, 1040) + 1}`;
  return {
    body: `Created ${nextCode}: ${parsed.title}. Assigned to ${assignee?.name ?? ctx.agent.name}${goal ? ` for ${goal.title}` : ""}.`,
    trace: [
      `createTask -> ${nextCode}`,
      `assignTask -> ${assignee?.name ?? ctx.agent.name}`,
      ...(goal ? [`goalLink -> ${goal.title}`] : []),
    ],
    actions: [{ label: "Open in Work", run: () => ctx.openTaskByCode(nextCode) }],
  };
}

function buildStatusReport(ctx: IntentContext): IntentReply {
  const working = ctx.agents.filter((agent) => agent.status === "working").length;
  const blocked = ctx.agents.filter((agent) => agent.status === "blocked").length;
  const pending = companyApprovals(ctx.state, ctx.state.activeCompanyId).filter((approval) => approval.status === "pending").length;
  const openTasks = ctx.tasks.filter((task) => task.status !== "done");
  const byStatus = openTasks.reduce<Record<TaskStatus, number>>(
    (acc, task) => ({ ...acc, [task.status]: acc[task.status] + 1 }),
    { backlog: 0, todo: 0, in_progress: 0, in_review: 0, blocked: 0, done: 0 },
  );
  const company = ctx.state.companies[ctx.state.activeCompanyId];
  const spent = company.budgets.reduce((sum, line) => sum + line.spent, 0);

  return {
    body: formatLines([
      `Agents: ${working} working, ${blocked} blocked.`,
      `Open work: ${fmtNum(openTasks.length)} tasks (${STATUS_LABEL.todo} ${byStatus.todo}, ${STATUS_LABEL.in_progress} ${byStatus.in_progress}, ${STATUS_LABEL.in_review} ${byStatus.in_review}, ${STATUS_LABEL.blocked} ${byStatus.blocked}).`,
      `Approvals: ${pending} pending.`,
      `Spend: ${fmtMoneyExact(spent)} / ${fmtMoneyExact(company.monthlyBurnLimit)} this month.`,
    ]),
    trace: ["readState -> agents/tasks/approvals", "report -> operating summary"],
  };
}

function buildBudgetReport(ctx: IntentContext): IntentReply {
  const company = ctx.state.companies[ctx.state.activeCompanyId];
  const over = ctx.agents.filter(
    (agent) => agent.monthlyBudget > 0 && agent.spent / agent.monthlyBudget >= 0.9,
  );
  const lines = company.budgets.map(
    (line) => `${line.department}: ${fmtMoneyExact(line.spent)} / ${fmtMoneyExact(line.limit)}`,
  );
  const riskLines = over.map(
    (agent) => `${agent.name}: ${fmtMoneyExact(agent.spent)} / ${fmtMoneyExact(agent.monthlyBudget)}`,
  );

  return {
    body: formatLines([...lines, ...(riskLines.length ? ["Over 90%:", ...riskLines] : ["No agent is over 90% of monthly budget."])]),
    trace: ["readState -> company.budgets", "scanAgents -> budget risk"],
  };
}

function runIntent(input: string, ctx: IntentContext, dispatch: ReturnType<typeof useStore>["dispatch"]): IntentReply {
  const text = input.trim();
  const create = createTaskReply(text, ctx);
  if (create) {
    const parsed = parseCreate(text);
    const assignee = parsed?.assigneeName ? matchAgent(parsed.assigneeName, ctx.agents) : ctx.agent;
    const goal = parsed?.goalFragment ? matchGoal(parsed.goalFragment, ctx.goals) : undefined;
    if (parsed?.title && assignee && (!parsed.goalFragment || goal)) {
      dispatch({
        type: "createTask",
        title: parsed.title,
        assigneeId: assignee.id,
        priority: parsed.priority,
        goalId: goal?.id,
        by: ctx.agent.id,
      });
    }
    return create;
  }

  const assign = text.match(/\bassign\s+(HAL-\d+)\s+to\s+(.+)$/i);
  if (assign) {
    const task = matchTaskCode(assign[1], ctx.tasks);
    const assigneeName = assign[2].trim();
    const assignee = matchAgent(assigneeName, ctx.agents);
    if (!task) {
      return { body: `I could not find task ${assign[1].toUpperCase()}.`, trace: ["assignTask -> unresolved task"] };
    }
    if (!assignee) {
      return {
        body: `I could not find an agent named "${assigneeName}". Closest matches: ${closestNames(assigneeName, ctx.agents, (agent) => agent.name)}.`,
        trace: ["assignTask -> unresolved assignee"],
      };
    }
    dispatch({ type: "assignTask", id: task.id, assigneeId: assignee.id });
    return {
      body: `Assigned ${task.code} to ${assignee.name}.`,
      trace: [`assignTask -> ${task.code}`, `assignee -> ${assignee.name}`],
      actions: [{ label: "Open in Work", run: () => ctx.openTaskByCode(task.code) }],
    };
  }

  const move = text.match(/\bmove\s+(HAL-\d+)\s+to\s+(.+)$/i);
  if (move) {
    const task = matchTaskCode(move[1], ctx.tasks);
    const status = parseStatus(move[2]);
    if (!task) {
      return { body: `I could not find task ${move[1].toUpperCase()}.`, trace: ["moveTask -> unresolved task"] };
    }
    if (!status) {
      return {
        body: `I could not map "${move[2].trim()}" to a task status. Try todo, in progress, review, blocked, or done.`,
        trace: ["moveTask -> unresolved status"],
      };
    }
    dispatch({ type: "moveTask", id: task.id, status });
    return {
      body: `Moved ${task.code} to ${STATUS_LABEL[status]}.`,
      trace: [`moveTask -> ${task.code}`, `status -> ${status}`],
      actions: [{ label: "Open in Work", run: () => ctx.openTaskByCode(task.code) }],
    };
  }

  const pauseResume = text.match(/\b(pause|resume)\s+(.+)$/i);
  if (pauseResume) {
    const verb = pauseResume[1].toLowerCase();
    const name = pauseResume[2].trim();
    const target = matchAgent(name, ctx.agents);
    if (!target) {
      return {
        body: `I could not find an agent named "${name}". Closest matches: ${closestNames(name, ctx.agents, (agent) => agent.name)}.`,
        trace: [`${verb}Agent -> unresolved agent`],
      };
    }
    if (target.kind === "human") {
      return {
        body: `${target.name} is a human operator, so I will not ${verb} them from chat.`,
        trace: [`${verb}Agent -> refused human target`],
      };
    }
    dispatch({ type: verb === "pause" ? "pauseAgent" : "resumeAgent", id: target.id });
    return {
      body: `${verb === "pause" ? "Paused" : "Resumed"} ${target.name}.`,
      trace: [`${verb}Agent -> ${target.name}`],
    };
  }

  if (/\b(status|how are we doing|report)\b/i.test(text)) {
    return buildStatusReport(ctx);
  }

  if (/\b(budget|spend)\b/i.test(text)) {
    return buildBudgetReport(ctx);
  }

  const install = text.match(/\binstall\s+(.+?)\s+on\s+(.+)$/i);
  if (install) {
    const skillName = install[1].trim();
    const agentNameText = install[2].trim();
    const skill = bestMatch(skillName, ctx.skills, (item) => `${item.name} ${item.id} ${item.pack}`);
    const target = matchAgent(agentNameText, ctx.agents);
    if (!skill) {
      return {
        body: `I could not find a skill matching "${skillName}". Closest matches: ${closestNames(skillName, ctx.skills, (item) => item.name)}.`,
        trace: ["toggleSkill -> unresolved skill"],
      };
    }
    if (!target) {
      return {
        body: `I could not find an agent named "${agentNameText}". Closest matches: ${closestNames(agentNameText, ctx.agents, (agent) => agent.name)}.`,
        trace: ["toggleSkill -> unresolved agent"],
      };
    }
    if (target.skills.some((name) => normalize(name) === normalize(skill.name))) {
      return {
        body: `${target.name} already has ${skill.name} installed.`,
        trace: [`toggleSkill -> already installed`, `agent -> ${target.name}`],
      };
    }
    dispatch({ type: "toggleSkill", agentId: target.id, skill: skill.name });
    return {
      body: `Installed ${skill.name} on ${target.name}.`,
      trace: [`toggleSkill -> ${skill.name}`, `agent -> ${target.name}`],
    };
  }

  if (/\b(what can you do|help)\b/i.test(text)) {
    return {
      body: formatLines(["I can operate the OS from chat. Try:", ...HELP_LINES.map((line) => `- ${line}`)]),
      trace: ["help -> examples"],
    };
  }

  return {
    body: formatLines([
      "I did not take an OS action because I could not resolve that instruction.",
      "Try one of these:",
      `- ${HELP_LINES[0]}`,
      `- ${HELP_LINES[1]}`,
      `- ${HELP_LINES[3]}`,
    ]),
    trace: ["intent -> fallback", "dispatch -> skipped"],
  };
}

export function SpaceView() {
  const { state, dispatch } = useStore();
  const [selectedAgentId, setSelectedAgentId] = useState<string | undefined>();
  const [conversations, setConversations] = useState<Record<string, ChatMessage[]>>({});
  const [draft, setDraft] = useState("");
  const [working, setWorking] = useState<WorkingState | undefined>();
  const [localReady, setLocalReady] = useState(false);
  const threadRef = useRef<HTMLDivElement | null>(null);
  const latestStateRef = useRef(state);
  const timersRef = useRef<{ interval?: number; timeout?: number }>({});
  const abortsRef = useRef<Set<AbortController>>(new Set());

  latestStateRef.current = state;

  const allSkills = useMemo(
    () => [...SKILLS, ...state.customSkills],
    [state.customSkills],
  );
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
  const selectedAgent = useMemo(
    () => agents.find((agent) => agent.id === selectedAgentId),
    [agents, selectedAgentId],
  );
  const messages = selectedAgent ? conversations[selectedAgent.id] ?? [] : [];
  const kimiDefault = useMemo(
    () => agents.find((agent) => agent.runtime === "Kimi Code") ?? agents[0],
    [agents],
  );

  const openTaskByCode = (code: string) => {
    const snapshot = latestStateRef.current;
    const task = companyTasks(snapshot, snapshot.activeCompanyId).find((item) => item.code === code);
    dispatch({ type: "navigate", view: "work" });
    if (task) dispatch({ type: "selectTask", id: task.id });
  };

  useEffect(() => {
    if (kimiDefault && !agents.some((agent) => agent.id === selectedAgentId)) {
      setSelectedAgentId(kimiDefault.id);
    }
  }, [agents, kimiDefault, selectedAgentId]);

  useEffect(() => {
    if (!selectedAgent || conversations[selectedAgent.id]) return;
    setConversations((prev) => ({
      ...prev,
      [selectedAgent.id]: [createGreeting(selectedAgent)],
    }));
  }, [conversations, selectedAgent]);

  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length, working?.index, selectedAgentId]);

  useEffect(() => {
    return () => {
      if (timersRef.current.interval) window.clearInterval(timersRef.current.interval);
      if (timersRef.current.timeout) window.clearTimeout(timersRef.current.timeout);
      abortsRef.current.forEach((controller) => controller.abort());
      abortsRef.current.clear();
    };
  }, []);

  // Probe the local Kimi runtime bridge (Vite middleware spawns the user's
  // own kimi CLI with its stored credentials - everything stays on-device).
  useEffect(() => {
    let cancelled = false;
    fetch("/local-runtime/status")
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => {
        if (!cancelled && s) setLocalReady(Boolean(s.ready));
      })
      .catch(() => {
        if (!cancelled) setLocalReady(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const appendMessages = (agentId: string, additions: ChatMessage[]) => {
    setConversations((prev) => ({
      ...prev,
      [agentId]: [...(prev[agentId] ?? []), ...additions],
    }));
  };

  const requestWithTimeout = (durationMs: number) => {
    const controller = new AbortController();
    abortsRef.current.add(controller);
    const timeout = window.setTimeout(() => controller.abort(), durationMs);
    return {
      signal: controller.signal,
      dispose: () => {
        window.clearTimeout(timeout);
        abortsRef.current.delete(controller);
      },
    };
  };

  const stopWorkingInterval = () => {
    if (timersRef.current.interval) {
      window.clearInterval(timersRef.current.interval);
      timersRef.current.interval = undefined;
    }
  };

  const startWorkingTrace = (agentId: string, steps: string[], intervalMs = 260) => {
    stopWorkingInterval();
    setWorking({ agentId, steps, index: 0 });
    timersRef.current.interval = window.setInterval(() => {
      setWorking((current) =>
        current && current.agentId === agentId
          ? { ...current, index: (current.index + 1) % current.steps.length }
          : current,
      );
    }, intervalMs);
  };

  const runTaskWithLocalRuntime = async (conversationAgentId: string, task: Task, assignee: Agent) => {
    startWorkingTrace(
      conversationAgentId,
      ["kimi cli: invoking local runtime", "kimi cli: agent is working"],
      900,
    );
    const req = requestWithTimeout(240_000);
    try {
      const outcome = await executeAgentRun(
        latestStateRef.current,
        dispatch,
        task,
        assignee,
        "space",
        req.signal,
      );
      switch (outcome.kind) {
        case "ok": {
          const quotes = outcome.reply
            .split(/\n+/)
            .map((line) => line.trim())
            .filter(Boolean)
            .slice(0, 2)
            .map((line) => `"${line}"`);
          appendMessages(conversationAgentId, [
            {
              id: localId("agent"),
              role: "agent",
              body: formatLines([
                `Ran ${task.code} with ${assignee.name} and applied the result to Work.`,
                ...quotes,
              ]),
              trace: [
                "kimi -p (local, execute)",
                `${(outcome.durationMs / 1000).toFixed(1)}s`,
                "run ledger -> tokens and cost recorded",
              ],
              actions: [{ label: "Open in Work", run: () => openTaskByCode(task.code) }],
            },
          ]);
          return;
        }
        case "busy":
          appendMessages(conversationAgentId, [
            {
              id: localId("agent"),
              role: "agent",
              body: "The local Kimi runtime is busy. Try again shortly and I will run it from the same task context.",
              trace: ["kimi cli -> runtime_busy", "execute -> skipped"],
            },
          ]);
          return;
        case "needs_approval":
          appendMessages(conversationAgentId, [
            {
              id: localId("agent"),
              role: "agent",
              body: `Budget approval is required before ${assignee.name} can run ${task.code}. Open Approvals to review the spend request. ${outcome.reason}`,
              trace: ["budget gate -> approval requested"],
            },
          ]);
          return;
        case "error": {
          const message = req.signal.aborted ? "local runtime timed out after 240s" : outcome.message;
          appendMessages(conversationAgentId, [
            {
              id: localId("agent"),
              role: "agent",
              body: `I could not run ${task.code}: ${message}.`,
              trace: ["kimi cli -> error", "execute -> skipped"],
            },
          ]);
          return;
        }
        default: {
          const _exhaustive: never = outcome;
          throw new Error(`Unhandled run outcome: ${_exhaustive}`);
        }
      }
    } catch (err) {
      const message =
        err instanceof DOMException && err.name === "AbortError"
          ? "local runtime timed out after 240s"
          : err instanceof Error
            ? err.message
            : String(err);
      appendMessages(conversationAgentId, [
        {
          id: localId("agent"),
          role: "agent",
          body: `I could not run ${task.code}: ${message}.`,
          trace: ["kimi cli -> error", "execute -> skipped"],
        },
      ]);
    } finally {
      req.dispose();
      stopWorkingInterval();
      setWorking(undefined);
    }
  };

  const sendMessage = () => {
    const body = draft.trim();
    if (!body || !selectedAgent || working) return;
    const agentAtSend = selectedAgent;
    const agentId = agentAtSend.id;
    setDraft("");
    appendMessages(agentId, [{ id: localId("user"), role: "user", body }]);

    if (timersRef.current.interval) window.clearInterval(timersRef.current.interval);
    if (timersRef.current.timeout) window.clearTimeout(timersRef.current.timeout);
    const steps = TRACE_STEPS.slice(0, agentAtSend.runtime === "Kimi Code" ? 3 : 2);
    startWorkingTrace(agentId, steps);

    timersRef.current.timeout = window.setTimeout(() => {
      stopWorkingInterval();
      const snapshot = latestStateRef.current;
      const activeAgents = companyAgents(snapshot, snapshot.activeCompanyId);
      const activeTasks = companyTasks(snapshot, snapshot.activeCompanyId);
      const activeGoals = companyGoals(snapshot, snapshot.activeCompanyId);
      const liveAgent = snapshot.agents[agentId] ?? agentAtSend;
      const runCode = parseRunTask(body);
      if (runCode) {
        const task = matchTaskCode(runCode, activeTasks);
        if (!task) {
          appendMessages(agentId, [
            {
              id: localId("agent"),
              role: "agent",
              body: `I could not find ${runCode}. Closest task codes: ${closestTaskCodes(runCode, activeTasks)}.`,
              trace: ["executeTask -> unresolved task"],
            },
          ]);
          setWorking(undefined);
          return;
        }
        const assignee = snapshot.agents[task.assigneeId];
        if (!assignee) {
          appendMessages(agentId, [
            {
              id: localId("agent"),
              role: "agent",
              body: `I found ${task.code}, but its assignee is missing from the org state.`,
              trace: ["executeTask -> unresolved assignee"],
            },
          ]);
          setWorking(undefined);
          return;
        }
        if (!localReady) {
          appendMessages(agentId, [
            {
              id: localId("agent"),
              role: "agent",
              body: `Running ${task.code} requires the local Kimi runtime. Start or reconnect the local runtime, then try again.`,
              trace: ["local-runtime/status -> not ready", "execute -> skipped"],
            },
          ]);
          setWorking(undefined);
          return;
        }
        void runTaskWithLocalRuntime(agentId, task, assignee);
        return;
      }
      const reply = runIntent(
        body,
        {
          state: snapshot,
          agent: liveAgent,
          agents: activeAgents,
          tasks: activeTasks,
          goals: activeGoals,
          skills: allSkills,
          openTaskByCode,
        },
        dispatch,
      );
      const isFallback = reply.trace?.includes("intent -> fallback");
      if (!isFallback || !localReady) {
        appendMessages(agentId, [{ id: localId("agent"), role: "agent", ...reply }]);
        setWorking(undefined);
        return;
      }
      // No OS command matched: hand the message to the real local Kimi CLI.
      startWorkingTrace(agentId, ["kimi cli: invoking local runtime", "kimi cli: waiting for response"], 900);
      void (async () => {
        const req = requestWithTimeout(240_000);
        try {
          const res = await fetch("/local-runtime/kimi/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: req.signal,
            body: JSON.stringify({
              agentId,
              message: `You are ${liveAgent.name}, ${liveAgent.title} at ${snapshot.companies[snapshot.activeCompanyId]?.name ?? "the company"}${snapshot.companies[snapshot.activeCompanyId]?.mission ? ` (mission: ${snapshot.companies[snapshot.activeCompanyId].mission})` : ""}, speaking inside a company-OS chat. Answer the operator's message in 2-4 concise sentences, in character, no preamble. Message: ${body}`,
            }),
          });
          const data = (await res.json().catch(() => ({}))) as LocalKimiResponse;
          if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
          const durationMs = typeof data.durationMs === "number" ? data.durationMs : 0;
          appendMessages(agentId, [
            {
              id: localId("agent"),
              role: "agent",
              body: data.reply ?? "",
              trace: [
                `kimi -p (local, ${liveAgent.model ?? "k3"})`,
                ...(data.trace ?? []),
                ...(data.resumed ? ["session resumed - context carried over"] : []),
                `done in ${(durationMs / 1000).toFixed(1)}s - credentials: ~/.kimi-code`,
              ],
            },
          ]);
        } catch (err) {
          appendMessages(agentId, [
            {
              id: localId("agent"),
              role: "agent",
              body: formatLines([
                "Local Kimi runtime could not answer that.",
                `- ${err instanceof Error ? err.message : String(err)}`,
                "OS commands still work - try 'help'.",
              ]),
              trace: ["kimi cli -> error", "fallback -> local intents only"],
            },
          ]);
        } finally {
          req.dispose();
          stopWorkingInterval();
          setWorking(undefined);
        }
      })();
    }, 780);
  };

  const onComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendMessage();
    }
  };

  if (!selectedAgent) {
    return (
      <div className="page space-page">
        <Empty icon={<Sparkles size={18} />} title="No operator available" hint="Switch to a company with active agents." />
      </div>
    );
  }

  return (
    <div className="page space-page">
      <div className="space-shell">
        <aside className="panel space-rail">
          <header className="panel-head">
            <h3>Choose your operator</h3>
          </header>
          <div className="space-operator-list">
            {agents.map((agent) => (
              <button
                className={`space-operator clickable${agent.id === selectedAgent.id ? " active" : ""}`}
                key={agent.id}
                onClick={() => setSelectedAgentId(agent.id)}
                type="button"
              >
                <Avatar agent={agent} />
                <span className="grow ellip">
                  <span className="space-operator-name ellip">{agent.name}</span>
                  <span className="space-operator-title ellip">{agent.title}</span>
                </span>
                <span className="space-operator-meta">
                  {agent.runtime === "Kimi Code" && <Badge tone="accent">kimi</Badge>}
                  <StatusBadge status={agent.status} />
                </span>
              </button>
            ))}
          </div>
          <footer className="space-rail-foot">
            <KimiConnect />
          </footer>
        </aside>

        <section className="panel space-chat">
          <header className="space-chat-head">
            <Avatar agent={selectedAgent} size="lg" />
            <div className="grow">
              <div className="row">
                <h1>{selectedAgent.name}</h1>
                <StatusBadge status={selectedAgent.status} />
              </div>
              <div className="space-agent-title">{selectedAgent.title}</div>
              <div className="space-chip-row">
                <span className="badge mono">{selectedAgent.runtime ?? "runtime"}</span>
                <span className="badge mono">{selectedAgent.model ?? "model"}</span>
                {selectedAgent.runtime === "Kimi Code" &&
                  (localReady ? (
                    <Badge tone="accent" dot>local runtime</Badge>
                  ) : (
                    <Badge tone="idle">simulated</Badge>
                  ))}
              </div>
            </div>
          </header>

          <div className="space-thread" ref={threadRef}>
            {messages.map((message) => (
              <article className={`space-message ${message.role}`} key={message.id}>
                {message.role === "agent" && <Avatar agent={selectedAgent} presence={false} size="sm" />}
                <div className="space-message-stack">
                  <div className="space-bubble">
                    {message.body.split("\n").map((line) => (
                      <p key={line}>{line}</p>
                    ))}
                  </div>
                  {(message.trace || message.actions) && (
                    <div className="space-trace">
                      <SquareTerminal size={14} />
                      <div className="grow">
                        {message.trace?.map((line) => (
                          <div className="mono" key={line}>{line}</div>
                        ))}
                        {message.actions && (
                          <div className="space-action-row">
                            {message.actions.map((action) => (
                              <button className="btn sm" key={action.label} onClick={action.run} type="button">
                                {action.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </article>
            ))}

            {working?.agentId === selectedAgent.id && (
              <article className="space-message agent">
                <Avatar agent={selectedAgent} presence={false} size="sm" />
                <div className="space-message-stack">
                  <div className="space-bubble space-working">
                    <span>Working</span>
                    <span className="space-dots"><i /><i /><i /></span>
                  </div>
                  <div className="space-live-trace mono">{working.steps[working.index]}</div>
                </div>
              </article>
            )}
          </div>

          <footer className="space-composer">
            <textarea
              aria-label={`Tell ${firstName(selectedAgent.name)} what to do`}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onComposerKeyDown}
              placeholder={`Tell ${firstName(selectedAgent.name)} what to do - e.g. 'create task: refresh onboarding emails, assign to Bea, p1'`}
              rows={2}
              value={draft}
            />
            <button className="btn primary space-send" disabled={!draft.trim() || Boolean(working)} onClick={sendMessage} type="button">
              <Send size={14} />
              Send
            </button>
          </footer>
        </section>
      </div>
    </div>
  );
}
