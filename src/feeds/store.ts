import snapshot from "../data/snapshot.json" with { type: "json" };
import type { FetchLike } from "../net/client.ts";
import { refreshFeeds } from "./refresh.ts";
import type { Feeds } from "./types.ts";
import { validFeeds } from "./validate.ts";

const KEY = "feeds:v1";
const LOCK = "feeds:v1:refreshing";
const MAX_CHARS = 512 * 1024;
const STALE_MS = 6 * 3600_000;
/** How long one refresh keeps others out. Longer than a refresh can take; KV's shortest expiry is 60 seconds. */
const LOCK_SECONDS = 120;

const EMPTY: Feeds = { version: 1, attemptedAt: "1970-01-01T00:00:00.000Z", products: {}, articles: [], sources: [] };
/** The copy shipped with the code. */
const bundled = (): Feeds => validFeeds(snapshot, new Date(Math.max(Date.now(), Date.parse(snapshot.attemptedAt)))) ?? EMPTY;

export async function loadFeeds(kv: KVNamespace | undefined): Promise<Feeds> {
  const base = bundled();
  if (!kv) return base;
  try {
    const text = await kv.get(KEY);
    const stored = text && text.length <= MAX_CHARS ? validFeeds(JSON.parse(text), new Date()) : null;
    return stored && stored.attemptedAt > base.attemptedAt ? stored : base;
  } catch {
    return base;
  }
}

export const isStale = (feeds: Feeds, now: Date): boolean => !(now.getTime() - Date.parse(feeds.attemptedAt) < STALE_MS);

export const saveFeeds = (kv: KVNamespace, feeds: Feeds): Promise<void> => kv.put(KEY, JSON.stringify(feeds));

let inFlight: Promise<Feeds> | null = null;
let startedAt = 0;

/**
 * Refreshes and saves, unless someone else is already doing it. The KV lock is approximate, because KV
 * takes a while to agree worldwide, but a few extra refreshes do no harm. Without KV there is nowhere
 * to keep the result, so nothing is fetched.
 */
export function refreshAndSave(kv: KVNamespace | undefined, fetcher: FetchLike, now: Date): Promise<Feeds> {
  if (!kv) return loadFeeds(kv);
  // Workers can end a request part way, which would leave this promise hanging for ever.
  if (Date.now() - startedAt > LOCK_SECONDS * 1000) inFlight = null;
  if (inFlight) return inFlight;
  startedAt = Date.now();
  const mine = (inFlight = (async () => {
    const current = await loadFeeds(kv);
    try {
      if (await kv.get(LOCK)) return current;
      await kv.put(LOCK, "1", { expirationTtl: LOCK_SECONDS });
      const fresh = await refreshFeeds(current, fetcher, now);
      await saveFeeds(kv, fresh);
      return fresh;
    } catch {
      return current;
    }
  })().finally(() => { if (inFlight === mine) inFlight = null; }));
  return mine;
}
