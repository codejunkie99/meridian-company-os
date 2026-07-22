// Whole-state persistence API: the client store is the source of truth and
// debounce-saves snapshots here; on boot it hydrates from the last snapshot.

import type { Connect, Plugin } from "vite";
import type { IncomingMessage } from "node:http";
import { kvGet, kvPut, kvDel } from "./db";

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

const MAX_STATE_BYTES = 8 * 1024 * 1024;

export function stateApi(): Plugin {
  const handler: Connect.NextHandleFunction = (req, res, next) => {
    const url = (req.url ?? "").split("?")[0];
    if (url !== "/api/state") return next();

    if (req.method === "GET") {
      const raw = kvGet("state");
      res.statusCode = raw ? 200 : 204;
      res.setHeader("Content-Type", "application/json");
      res.end(raw ?? "");
      return;
    }

    if (req.method === "PUT") {
      return readBody(req)
        .then((raw) => {
          if (raw.length > MAX_STATE_BYTES) throw new Error("state too large");
          JSON.parse(raw); // validate
          kvPut("state", raw);
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ ok: true, bytes: raw.length }));
        })
        .catch((e) => {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: String(e instanceof Error ? e.message : e) }));
        });
    }

    if (req.method === "DELETE") {
      kvDel("state");
      res.statusCode = 200;
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    return next();
  };
  return {
    name: "state-api",
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}
