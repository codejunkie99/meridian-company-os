import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import type { Connect, Plugin } from "vite";
import type { IncomingMessage, ServerResponse } from "node:http";
import { localKimiBridge } from "./server/kimiBridge";
import { stateApi } from "./server/stateApi";

// Kimi device-flow OAuth proxy (RFC 8628). Keeps the client id off the client
// bundle and avoids CORS. Endpoint/client id follow the public opencode
// integration; if Moonshot rotates them, update the constants here only.
const KIMI_AUTH_BASE = "https://auth.kimi.com/api/oauth";
const KIMI_CLIENT_ID = "17e5f671-d194-4dfb-9706-5516cb48c098";

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

async function forward(
  req: IncomingMessage,
  res: ServerResponse,
  path: string,
  extra: Record<string, string>,
) {
  try {
    const incoming = await readBody(req);
    const params = new URLSearchParams(incoming);
    for (const [k, v] of Object.entries(extra)) params.set(k, v);
    const upstream = await fetch(`${KIMI_AUTH_BASE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
    });
    const text = await upstream.text();
    res.statusCode = upstream.status;
    res.setHeader("Content-Type", upstream.headers.get("content-type") ?? "application/json");
    res.end(text);
  } catch (err) {
    res.statusCode = 502;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "proxy_failure", detail: String(err) }));
  }
}

function kimiOAuthProxy(): Plugin {
  const handler: Connect.NextHandleFunction = (req, res, next) => {
    if (req.method !== "POST") return next();
    if (req.url === "/kimi-oauth/device") {
      return forward(req, res, "/device_authorization", { client_id: KIMI_CLIENT_ID });
    }
    if (req.url === "/kimi-oauth/token") {
      return forward(req, res, "/token", { client_id: KIMI_CLIENT_ID });
    }
    return next();
  };
  return {
    name: "kimi-oauth-proxy",
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}

export default defineConfig({
  plugins: [react(), kimiOAuthProxy(), localKimiBridge(), stateApi()],
  // Local-first: the runtime bridge spawns the user's CLI, so never expose
  // the dev server beyond this machine.
  server: { port: 4173, host: "127.0.0.1" },
  preview: { port: 4173, host: "127.0.0.1" },
});
