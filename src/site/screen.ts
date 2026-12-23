import { LIMITS, USER_AGENT } from "../config.ts";
import type { Client } from "../net/client.ts";
import { readPicture, type Picture } from "./image.ts";

/** The part of Cloudflare's Browser Run binding we use. */
export interface ScreenOptions {
  url: string; viewport: { width: number; height: number }; screenshotOptions: { type: "webp"; quality: number };
  gotoOptions: { waitUntil: "load"; timeout: number }; bestAttempt: boolean; waitForTimeout: number;
  allowRequestPattern: string[]; userAgent: string; cacheTTL: number;
}
export interface ScreenBrowser { quickAction(action: "screenshot", options: ScreenOptions): Promise<Response> }

/** Big public file hosts. Their addresses don't need looking up for every check. */
const KNOWN = new Set([
  "fonts.googleapis.com", "fonts.gstatic.com", "ajax.googleapis.com", "cdn.jsdelivr.net", "cdnjs.cloudflare.com", "unpkg.com", "code.jquery.com",
  "use.typekit.net", "p.typekit.net", "use.fontawesome.com", "kit.fontawesome.com", "ka-f.fontawesome.com", "maxcdn.bootstrapcdn.com", "stackpath.bootstrapcdn.com",
  "static.wixstatic.com", "static.parastorage.com", "siteassets.parastorage.com", "images.squarespace-cdn.com", "assets.squarespace.com", "static1.squarespace.com",
  "cdn.shopify.com", "assets-global.website-files.com", "cdn.prod.website-files.com", "i0.wp.com", "s0.wp.com", "c0.wp.com", "s.w.org",
]);
/** Bring in more files from their partners, and a picture doesn't need them. */
const TRACKERS = /(^|\.)(googletagmanager|google-analytics|doubleclick|googlesyndication|googleadservices|facebook|hotjar|clarity|segment|hubspot|hs-scripts|hs-analytics|linkedin|licdn|tiktok|intercom|intercomcdn|tawk|cookiebot|onetrust|cookielaw|newrelic|sentry|plausible|matomo|recaptcha)\.[a-z.]+$/i;

/**
 * The hosts the browser may load from: the page's own, plus those named in the HTML we already read, once
 * we've seen that they're on the public internet. Everything else is refused, whatever a script asks for.
 */
export async function allowedHosts(c: Client, pageHost: string, named: string[], preview: boolean): Promise<string[]> {
  if (!(await c.mayOpen(pageHost))) return [];
  if (preview) return [pageHost]; // the browser is on the developer's own machine
  const wanted = named.filter((h) => !TRACKERS.test(h) && !KNOWN.has(h));
  const known = named.some((h) => KNOWN.has(h)) || wanted.length ? [...KNOWN] : [];
  // Each lookup is two requests, and a few are kept back in case we need the sharing picture instead. The site's own other names come first.
  const root = pageHost.replace(/^www\./, "");
  const checked = wanted.sort((a, b) => Number(b.endsWith(root)) - Number(a.endsWith(root))).slice(0, Math.max(0, Math.floor((c.left - 5) / 2)));
  const ok = await Promise.all(checked.map((h) => c.mayOpen(h)));
  return [pageHost, ...known, ...checked.filter((_, i) => ok[i])];
}

/** Compared against whole addresses. No port, sign-in details, plain http or bare IP address can match. */
export const allowPattern = (hosts: string[]): string => `^https://(?:${hosts.map((h) => h.replace(/[.\\]/g, "\\$&")).join("|")})/`;

/** One look at the homepage in Cloudflare's own browser: no clicks, no scrolling, nothing kept. Null if anything goes wrong. */
export async function takeScreen(browser: ScreenBrowser, url: string, hosts: string[], gone?: AbortSignal): Promise<Picture | null> {
  if (!hosts.length || gone?.aborted) return null;
  let stop!: (v: null) => void;
  const late = new Promise<null>((r) => { stop = r; });
  const timer = setTimeout(() => stop(null), LIMITS.screenMs);
  gone?.addEventListener("abort", () => stop(null), { once: true });
  const take = async (): Promise<Picture | null> => {
    const res = await browser.quickAction("screenshot", {
      url,
      viewport: { width: 1280, height: 800 },
      screenshotOptions: { type: "webp", quality: 70 },
      gotoOptions: { waitUntil: "load", timeout: 9000 },
      bestAttempt: true, // a slow advert shouldn't cost us the whole picture
      waitForTimeout: 600,
      allowRequestPattern: [allowPattern(hosts), "^data:"],
      userAgent: `Mozilla/5.0 (compatible; ${USER_AGENT})`,
      cacheTTL: 0,
    });
    const size = Number(res.headers.get("content-length") ?? 0);
    if (!res.ok || size > LIMITS.screenBytes) { await res.body?.cancel().catch(() => {}); return null; }
    const bytes = new Uint8Array(await res.arrayBuffer());
    const picture = bytes.length <= LIMITS.screenBytes ? readPicture(bytes) : null;
    return picture?.type === "image/webp" ? picture : null;
  };
  try {
    return await Promise.race([take(), late]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
