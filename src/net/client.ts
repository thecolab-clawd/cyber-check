import { DOH_URL, LIMITS, optedOut, PREVIEW_SITES, USER_AGENT, type Mode } from "../config.ts";
import { validateHost } from "./hostname.ts";
import { isPublicAddress } from "./ip.ts";
import { readPicture, type Picture } from "../site/image.ts";
import { tidy } from "./tidy.ts";

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export type DnsType = "A" | "AAAA" | "MX" | "TXT" | "CAA" | "DS" | "SOA" | "NS" | "CNAME";
const TYPE_NUMBER: Record<DnsType, number> = { A: 1, NS: 2, CNAME: 5, SOA: 6, MX: 15, TXT: 16, AAAA: 28, DS: 43, CAA: 257 };

export type DnsAnswer =
  | { kind: "ok"; records: string[]; validated: boolean }
  | { kind: "none"; nameExists: boolean; validated: boolean }
  | { kind: "error"; badSignature: boolean };

export interface Hop { url: string; status: number; headers: Headers }
export type Visit =
  | { kind: "page"; hops: Hop[]; last: Hop; html: string | null; truncated: boolean }
  | { kind: "elsewhere"; hops: Hop[]; to: URL }
  | { kind: "no-address"; hops: Hop[] }
  | { kind: "refused"; hops: Hop[]; why?: "odd" | "name" | "opted-out" | "preview" }
  | { kind: "error"; hops: Hop[]; /** Too many redirects. */ loop?: true };

const FAILED: DnsAnswer = { kind: "error", badSignature: false };

/** Joins the quoted chunks of a TXT record as DNS-over-HTTPS returns them. */
export function decodeTxt(data: string): string {
  const chunks = [...data.matchAll(/"((?:\\.|[^"\\])*)"/gs)].map((m) => m[1]!);
  return (chunks.length ? chunks.join("") : data).replace(/\\(\d{3}|.)/gs, (_, e: string) =>
    e.length === 3 ? String.fromCharCode(Number(e)) : e,
  );
}

async function readCapped(res: Response, max: number): Promise<string | null> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** Null when it's bigger than `max`. */
async function readBytes(res: Response, max: number): Promise<Uint8Array | null> {
  if (!res.body) return null;
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.byteLength; }
  return all;
}

/** Reads at most `max` bytes and says whether there was more. Used for homepages, which can be any size. */
async function readStart(res: Response, max: number): Promise<{ text: string; truncated: boolean }> {
  if (!res.body) return { text: "", truncated: false };
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return { text: text + decoder.decode(), truncated: false };
    const room = max - size;
    text += decoder.decode(value.byteLength > room ? value.subarray(0, room) : value, { stream: true });
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return { text, truncated: true };
    }
  }
}

export type RequestNote = { n: number; kind: "dns" | "visit" | "picture"; what: string; state: "start" | "done" | "failed" };

/**
 * Every outgoing request for one check goes through here, so the limits and
 * address rules cannot be skipped by an individual check.
 */
export class Client {
  private used = 0;
  private active = 0;
  private readonly waiting: (() => void)[] = [];
  private deadline: number;
  private readonly dnsCache = new Map<string, Promise<DnsAnswer>>();

  private readonly mode: Mode;
  private readonly fetcher: FetchLike;
  private readonly note: (n: RequestNote) => void;
  /** Set when the visitor leaves, so nothing more is asked of other sites. */
  private readonly gone: AbortSignal | undefined;

  constructor(mode: Mode, fetcher: FetchLike = (u, i) => fetch(u, i), totalMs: number = LIMITS.totalMs, note: (n: RequestNote) => void = () => {}, gone?: AbortSignal) {
    this.gone = gone;
    this.mode = mode;
    this.fetcher = fetcher;
    // Names can come from someone else's records, so they are cleaned before anyone sees them.
    this.note = (n) => note({ ...n, what: tidy(n.what, 300) });
    this.deadline = Date.now() + totalMs;
  }

  get requests(): number { return this.used; }

  canVisit(host: string): boolean {
    return this.mode === "production" || PREVIEW_SITES.includes(host);
  }

  /** Runs one request with the shared limits. Throws when a limit is reached. */
  private async limited<T>(kind: RequestNote["kind"], what: string, timeoutMs: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
    if (this.used >= LIMITS.requests) throw new Error("request limit");
    const n = ++this.used;
    if (this.active >= LIMITS.concurrency) await new Promise<void>((go) => this.waiting.push(go));
    else this.active++;
    try {
      const left = Math.min(timeoutMs, this.deadline - Date.now());
      if (left <= 0) throw new Error("out of time");
      if (this.gone?.aborted) throw new Error("visitor left");
      this.note({ n, kind, what, state: "start" });
      const result = await run(this.gone ? AbortSignal.any([AbortSignal.timeout(left), this.gone]) : AbortSignal.timeout(left));
      this.note({ n, kind, what, state: result === null ? "failed" : "done" });
      return result;
    } catch (e) {
      this.note({ n, kind, what, state: "failed" });
      throw e;
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.active--;
    }
  }

  dns(name: string, type: DnsType, opts: { skipValidation?: boolean; again?: boolean } = {}): Promise<DnsAnswer> {
    const key = `${name}|${type}|${opts.skipValidation ?? false}|${opts.again ?? false}`;
    let hit = this.dnsCache.get(key);
    if (!hit) {
      hit = this.lookup(name, type, opts.skipValidation ?? false).catch(() => FAILED);
      this.dnsCache.set(key, hit);
    }
    return hit;
  }

  private async lookup(name: string, type: DnsType, cd: boolean): Promise<DnsAnswer> {
    if (name.length > 253) return { kind: "none", nameExists: false, validated: false }; // no real name is longer
    const url = `${DOH_URL}?name=${encodeURIComponent(name)}&type=${type}${cd ? "&cd=1" : ""}`;
    const text = await this.limited("dns", `${type} ${name}`, LIMITS.dnsTimeoutMs, async (signal) => {
      const res = await this.fetcher(url, {
        headers: { accept: "application/dns-json", "user-agent": USER_AGENT },
        redirect: "manual",
        signal,
      });
      if (res.status !== 200) {
        await res.body?.cancel().catch(() => {});
        return null;
      }
      return readCapped(res, LIMITS.dnsResponseBytes);
    });
    if (text === null) return FAILED;
    const body = JSON.parse(text) as {
      Status?: unknown; Comment?: unknown; TC?: unknown; AD?: unknown; Answer?: { type?: unknown; data?: unknown }[];
    };
    if (body.Status === 2) {
      // Extended DNS errors 6 to 12 are about the DNSSEC signatures. 22 and 23 mean the name
      // servers didn't answer properly, which could be the real cause.
      const reasons = [...JSON.stringify(body.Comment ?? "").matchAll(/EDE\((\d+)\)/g)].map((m) => Number(m[1]));
      return { kind: "error", badSignature: reasons.some((r) => r >= 6 && r <= 12) && !reasons.some((r) => r === 22 || r === 23) };
    }
    if ((body.Status !== 0 && body.Status !== 3) || body.TC === true) return FAILED;
    const validated = body.AD === true;
    const records = (Array.isArray(body.Answer) ? body.Answer : [])
      .filter((a) => a.type === TYPE_NUMBER[type] && typeof a.data === "string")
      .map((a) => (type === "TXT" ? decodeTxt(a.data as string) : (a.data as string)));
    if (records.length) return { kind: "ok", records, validated };
    return { kind: "none", nameExists: body.Status === 0, validated };
  }

  /** "public" only when every address we can see is public. */
  private async addressState(host: string): Promise<"public" | "blocked" | "none" | "error"> {
    const answers = await Promise.all([this.dns(host, "A"), this.dns(host, "AAAA")]);
    const addresses = answers.flatMap((a) => (a.kind === "ok" ? a.records : []));
    if (addresses.some((a) => !isPublicAddress(a))) return "blocked";
    if (answers.some((a) => a.kind === "error")) return "error";
    return addresses.length ? "public" : "none";
  }

  /** True when we may open this name and every address behind it is public. */
  async mayOpen(host: string): Promise<boolean> {
    const target = validateHost(host);
    if (!target.ok || target.host !== host || optedOut(host) || !this.canVisit(host)) return false;
    return (await this.addressState(host).catch(() => "error")) === "public";
  }

  /** Allows a little more time, for pictures only. The number of requests stays the same. */
  extend(ms: number): void { this.deadline = Math.max(this.deadline, Date.now() + ms); }

  /** Requests this check can still make. */
  get left(): number { return LIMITS.requests - this.used; }

  /**
   * Fetches one picture the homepage itself points to. Sites often keep these on another company's
   * servers, so any public host is allowed, but each hop gets the same checks as a visit.
   */
  async picture(startUrl: string): Promise<Picture | null> {
    try {
      let url = new URL(startUrl);
      for (let i = 0; i <= LIMITS.pictureRedirects; i++) {
        if (url.protocol !== "https:" || url.port !== "" || url.username !== "" || url.password !== "") return null;
        if (!(await this.mayOpen(url.hostname))) return null;
        url.hash = "";
        const href = url.href;
        const got = await this.limited("picture", `https://${url.hostname}/`, LIMITS.pictureTimeoutMs, async (signal) => {
          const res = await this.fetcher(href, { method: "GET", headers: { "user-agent": USER_AGENT, accept: "image/*" }, redirect: "manual", cache: "no-store", signal });
          const bytes = res.status === 200 ? await readBytes(res, LIMITS.pictureBytes) : null;
          if (!bytes) await res.body?.cancel().catch(() => {});
          return { status: res.status, location: res.headers.get("location"), bytes };
        });
        if (got.bytes) return readPicture(got.bytes);
        if (![301, 302, 303, 307, 308].includes(got.status) || !got.location) return null;
        url = new URL(got.location, url);
      }
    } catch { /* A missing picture never matters. */ }
    return null;
  }

  /**
   * Visits a homepage the way a browser would. With `read`, the start of the final secure page is
   * returned to the rules, which only ever pass on short, named findings.
   * Every hop is checked again. Redirects to a different organisation are not followed.
   */
  async visit(startUrl: string, opts: { read?: boolean } = {}): Promise<Visit> {
    const hops: Hop[] = [];
    let url = new URL(startUrl);
    const start = validateHost(url.hostname);
    if (!start.ok) return { kind: "refused", hops };
    try {
      for (let i = 0; i <= LIMITS.redirects; i++) {
        const target = validateHost(url.hostname);
        if (
          !target.ok || url.port !== "" || url.username !== "" || url.password !== "" ||
          (url.protocol !== "http:" && url.protocol !== "https:")
        ) {
          return { kind: "refused", hops, why: target.ok ? "odd" : "name" };
        }
        if (target.domain !== start.domain) return { kind: "elsewhere", hops, to: url };
        if (optedOut(target.host)) return { kind: "refused", hops, why: "opted-out" };
        if (!this.canVisit(target.host)) return { kind: "refused", hops, why: "preview" };
        const state = await this.addressState(target.host);
        if (state === "blocked") return { kind: "refused", hops };
        if (state === "none") return { kind: "no-address", hops };
        if (state === "error") return { kind: "error", hops };

        url.hash = "";
        const href = url.href;
        const got = await this.limited("visit", `${url.protocol}//${target.host}/`, LIMITS.siteTimeoutMs, async (signal) => {
          const res = await this.fetcher(href, {
            method: "GET",
            headers: { "user-agent": USER_AGENT, accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8" },
            redirect: "manual",
            signal,
          });
          const wanted = opts.read && url.protocol === "https:" && res.status >= 200 && res.status < 300 &&
            /^\s*(text\/html|application\/xhtml\+xml)\b/i.test(res.headers.get("content-type") ?? "");
          // The headers still count if the page itself breaks off part way.
          const page = wanted ? await readStart(res, LIMITS.pageBytes).catch(() => null) : null;
          if (!page) await res.body?.cancel().catch(() => {});
          return { res, page };
        });
        const { res, page } = got;
        // Cloudflare answers 520-530 itself when it cannot reach a site.
        if (res.status >= 520 && res.status <= 530) return { kind: "error", hops };
        const hop: Hop = { url: href, status: res.status, headers: res.headers };
        hops.push(hop);
        const location = res.headers.get("location");
        if (![301, 302, 303, 307, 308].includes(res.status) || !location) return { kind: "page", hops, last: hop, html: page?.text ?? null, truncated: page?.truncated ?? false };
        url = new URL(location, url);
      }
    } catch {
      return { kind: "error", hops };
    }
    return { kind: "error", hops, loop: true };
  }
}
