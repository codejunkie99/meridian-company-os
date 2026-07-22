// SQLite persistence via node:sqlite (Node 22.5+). One KV table keeps this
// simple: the whole client state snapshot under 'state', kimi session ids
// under 'kimiSession:<agentId>'.

import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = path.resolve(".data");
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, "meridian.db"));
db.exec(`
  CREATE TABLE IF NOT EXISTS kv (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

const getStmt = db.prepare("SELECT value FROM kv WHERE key = ?");
const putStmt = db.prepare("INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)");
const delStmt = db.prepare("DELETE FROM kv WHERE key = ?");

export function kvGet(key: string): string | null {
  const row = getStmt.get(key) as { value: string } | undefined;
  return row ? row.value : null;
}

export function kvPut(key: string, value: string): void {
  putStmt.run(key, value);
}

export function kvDel(key: string): void {
  delStmt.run(key);
}
