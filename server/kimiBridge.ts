// Local Kimi runtime bridge with session continuity.
// Everything runs on this machine: the user's own kimi CLI + credentials.

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Connect, Plugin } from "vite";
import type { IncomingMessage, ServerResponse } from "node:http";
import { kvGet, kvPut } from "./db";

const KIMI_BIN =
  process.env.KIMI_BIN ?? path.join(os.homedir(), ".kimi-code", "bin", "kimi");
const KIMI_CREDS = path.join(os.homedir(), ".kimi-code", "credentials", "kimi-code.json");
const KIMI_WORKDIR = path.resolve(".kimi-runtime");
const CHAT_TIMEOUT_MS = 240_000;

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

function runtimeStatus() {
  const installed = fs.existsSync(KIMI_BIN);
  let hasRefreshToken = false;
  let tokenExpiresAt: number | null = null;
  try {
    const creds = JSON.parse(fs.readFileSync(KIMI_CREDS, "utf8"));
    hasRefreshToken = typeof creds.refresh_token === "string" && creds.refresh_token.length > 0;
    tokenExpiresAt = typeof creds.expires_at === "number" ? creds.expires_at : null;
  } catch {
    // no credentials file
  }
  return {
    installed,
    bin: installed ? KIMI_BIN : null,
    hasRefreshToken,
    tokenExpired: tokenExpiresAt !== null ? tokenExpiresAt < Date.now() / 1000 : null,
    ready: installed && hasRefreshToken,
  };
}

interface KimiRunResult {
  reply: string;
  sessionId: string | null;
  resumed: boolean;
  durationMs: number;
}

// Write the agent's installed skills as SKILL.md files so the kimi CLI can
// load them via --skills-dir. Returns the dir, or null when no skills.
function materializeSkills(agentKey: string, skills: Array<{ name: string; blurb: string }>): string | null {
  if (!skills.length) return null;
  const dir = path.join(KIMI_WORKDIR, "skills", agentKey.replace(/[^a-zA-Z0-9_-]/g, "_"));
  fs.rmSync(dir, { recursive: true, force: true });
  for (const skill of skills) {
    const slug = skill.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "skill";
    const skillDir = path.join(dir, slug);
    fs.mkdirSync(skillDir, { recursive: true });
    fs.writeFileSync(
      path.join(skillDir, "SKILL.md"),
      `---\nname: ${slug}\ndescription: "${skill.blurb.replace(/"/g, "'")}"\n---\n\n# ${skill.name}\n\n${skill.blurb}\n`,
    );
  }
  return dir;
}

function runOnce(message: string, sessionId: string | null, skillsDir: string | null): Promise<KimiRunResult> {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(KIMI_WORKDIR, { recursive: true });
    const args = [
      ...(sessionId ? ["-S", sessionId] : []),
      ...(skillsDir ? ["--skills-dir", skillsDir] : []),
      "-p",
      message,
      "--output-format",
      "stream-json",
    ];
    const started = Date.now();
    const child = spawn(KIMI_BIN, args, { cwd: KIMI_WORKDIR, env: process.env });
    let out = "";
    let err = "";
    const killer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error(`kimi timed out after ${CHAT_TIMEOUT_MS / 1000}s`));
    }, CHAT_TIMEOUT_MS);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => {
      clearTimeout(killer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(killer);
      if (code !== 0) {
        reject(new Error(err.trim() || `kimi exited with code ${code}`));
        return;
      }
      // stream-json: NDJSON lines; assistant messages carry content, the
      // trailing meta line carries the session id for continuity.
      let reply = "";
      let newSessionId: string | null = null;
      for (const line of out.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("{")) continue;
        try {
          const evt = JSON.parse(trimmed);
          if (evt.role === "assistant" && typeof evt.content === "string") {
            reply = evt.content;
          }
          if (evt.type === "session.resume_hint" && typeof evt.session_id === "string") {
            newSessionId = evt.session_id;
          }
        } catch {
          // non-JSON line, ignore
        }
      }
      resolve({
        reply: reply || "(empty response)",
        sessionId: newSessionId,
        resumed: Boolean(sessionId),
        durationMs: Date.now() - started,
      });
    });
  });
}

interface SkillSpec {
  name: string;
  blurb: string;
}

async function runKimi(agentKey: string, message: string, skills: SkillSpec[]): Promise<KimiRunResult> {
  const sessionKey = `kimiSession:${agentKey}`;
  const existing = kvGet(sessionKey);
  const skillsDir = materializeSkills(agentKey, skills);
  try {
    const result = await runOnce(message, existing, skillsDir);
    if (result.sessionId) kvPut(sessionKey, result.sessionId);
    return result;
  } catch (err) {
    // Stale session? Retry once cold before giving up.
    if (existing) {
      const result = await runOnce(message, null, skillsDir);
      if (result.sessionId) kvPut(sessionKey, result.sessionId);
      return result;
    }
    throw err;
  }
}

// FIFO run queue: runs execute one at a time (single local CLI), but callers
// no longer get bounced with 409 unless the queue is genuinely deep.
const MAX_QUEUE = 6;
let queueDepth = 0;
let queueTail: Promise<unknown> = Promise.resolve();

function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const result = queueTail.then(job, job);
  queueTail = result.catch(() => {});
  return result;
}

// Rough token/cost estimate: the CLI doesn't report usage in stream-json, so
// estimate from text volume (~4 chars/token) at kimi-k2 blended rates.
function estimateUsage(message: string, reply: string) {
  const tokens = Math.max(200, Math.round((message.length + reply.length) / 4) * 3);
  const costUsd = +((tokens / 1_000_000) * 1.8).toFixed(4);
  return { tokens, costUsd };
}

export function localKimiBridge(): Plugin {
  const handler: Connect.NextHandleFunction = (req, res, next) => {
    const url = (req.url ?? "").split("?")[0];

    if (url === "/local-runtime/status" && req.method === "GET") {
      return sendJson(res, 200, runtimeStatus());
    }

    if ((url === "/local-runtime/kimi/chat" || url === "/local-runtime/kimi/execute") && req.method === "POST") {
      if (queueDepth >= MAX_QUEUE) return sendJson(res, 409, { error: "runtime_busy" });
      queueDepth += 1;
      const isExecute = url.endsWith("/execute");
      return readBody(req)
        .then(async (raw) => {
          const body = JSON.parse(raw || "{}");
          if (typeof body.message !== "string" || !body.message.trim()) {
            throw new Error("missing message");
          }
          const agentKey = typeof body.agentId === "string" && body.agentId ? body.agentId : "default";
          const skills: SkillSpec[] = Array.isArray(body.skills)
            ? body.skills
                .filter((k: unknown): k is SkillSpec =>
                  typeof k === "object" && k !== null &&
                  typeof (k as SkillSpec).name === "string" &&
                  typeof (k as SkillSpec).blurb === "string")
                .slice(0, 12)
            : [];
          const message = body.message.slice(0, 8000);
          const result = await enqueue(() => runKimi(agentKey, message, skills));
          const usage = estimateUsage(message, result.reply);
          sendJson(res, 200, {
            reply: result.reply,
            durationMs: result.durationMs,
            resumed: result.resumed,
            mode: isExecute ? "execute" : "chat",
            tokens: usage.tokens,
            costUsd: usage.costUsd,
          });
        })
        .catch((e) => sendJson(res, 500, { error: String(e instanceof Error ? e.message : e) }))
        .finally(() => {
          queueDepth -= 1;
        });
    }

    return next();
  };
  return {
    name: "local-kimi-bridge",
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}
