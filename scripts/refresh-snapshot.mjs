// Rebuilds src/data/snapshot.json, the copy used until the live refresh has run.
// Usage: node scripts/refresh-snapshot.mjs   (Node 22.18 or later, which reads TypeScript directly)
import { readFile, writeFile } from "node:fs/promises";
import { refreshFeeds } from "../src/feeds/refresh.ts";
import { validFeeds } from "../src/feeds/validate.ts";

const path = new URL("../src/data/snapshot.json", import.meta.url);
const now = new Date();
const previous = await readFile(path, "utf8").then((t) => validFeeds(JSON.parse(t), now)).catch(() => null);
let requests = 0;
const feeds = await refreshFeeds(previous, (url, init) => (requests++, fetch(url, init)), now);
if (!validFeeds(feeds, now)) throw new Error("The result isn't usable, so the old snapshot was kept.");

const text = `${JSON.stringify(feeds)}\n`;
await writeFile(path, text);
console.log(`${requests} requests, ${Object.keys(feeds.products).length} products, ${feeds.articles.length} articles, ${Math.round(text.length / 1024)} KB`);
for (const s of feeds.sources) console.log(s.ok ? "ok    " : "FAILED", s.name, s.fetchedAt ?? "never read");
if (feeds.sources.some((s) => !s.ok)) process.exitCode = 1;
