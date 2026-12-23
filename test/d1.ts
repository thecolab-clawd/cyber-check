// @ts-nocheck: Node types are not installed
// A small stand-in for Cloudflare D1, on Node's own SQLite, so the real SQL runs in the tests.
import { readFileSync } from "node:fs";

import { DatabaseSync } from "node:sqlite";

export function d1(): { db: D1Database; rows: (sql: string) => any[] } {
  const raw = new DatabaseSync(":memory:");
  raw.exec(readFileSync(new URL("../migrations/0001_alerts.sql", import.meta.url), "utf8"));
  const prepare = (sql: string, args: unknown[] = []): any => ({
    bind: (...a: unknown[]) => prepare(sql, a),
    first: async () => raw.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: raw.prepare(sql).all(...args) }),
    run: async () => { raw.prepare(sql).run(...args); return {}; },
  });
  return { db: { prepare, batch: async (l: any[]) => { for (const s of l) await s.run(); return []; } } as unknown as D1Database, rows: (sql) => raw.prepare(sql).all() };
}
