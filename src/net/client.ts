import { DOH_URL, LIMITS, PREVIEW_SITES, USER_AGENT, type Mode } from "../config.ts";
import { validateHost } from "./hostname.ts";
import { isPublicAddress } from "./ip.ts";

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export type DnsType = "A" | "AAAA" | "MX" | "TXT" | "CAA" | "DS" | "SOA";
const TYPE_NUMBER: Record<DnsType, number> = { A: 1, SOA: 6, MX: 15, TXT: 16, AAAA: 28, DS: 43, CAA: 257 };

export type DnsAnswer =
  | { kind: "ok"; records: string[]; validated: boolean }
  | { kind: "none"; nameExists: boolean; validated: boolean }
  | { kind: "error"; badSignature: boolean };

export interface Hop { url: string; status: number; headers: Headers }
export type Visit =
  | { kind: "page"; hops: Hop[]; last: Hop }
  | { kind: "elsewhere"; hops: Hop[]; to: URL }
  | { kind: "no-address"; hops: Hop[] }
  | { kind: "refused"; hops: Hop[] }
  | { kind: "error"; hops: Hop[] };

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

/**
 * Every outgoing request for one check goes through here, so the limits and
 * address rules cannot be skipped by an individual check.
 */
export class Client {
  private used = 0;
  private active = 0;
  private readonly waiting: (() => void)[] = [];
  private readonly deadline: number;
  private readonly dnsCache = new Map<string, Promise<DnsAnswer>>();

  constructor(
    private readonly mode: Mode,
    private readonly fetcher: FetchLike = (u, i) => fetch(u, i),
    totalMs: number = LIMITS.totalMs,
  ) {
    this.deadline = Date.now() + totalMs;
  }

  canVisit(host: string): boolean {
    return this.mode === "production" || PREVIEW_SITES.includes(host);
  }

  /** Runs one request with the shared limits. Throws when a limit is reached. */
  private async limited<T>(timeoutMs: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
    if (this.used >= LIMITS.requests) throw new Error("request limit");
    this.used++;
    if (this.active >= LIMITS.concurrency) await new Promise<void>((go) => this.waiting.push(go));
    else this.active++;
    try {
      const left = Math.min(timeoutMs, this.deadline - Date.now());
      if (left <= 0) throw new Error("out of time");
      return await run(AbortSignal.timeout(left));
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
    const url = `${DOH_URL}?name=${encodeURIComponent(name)}&type=${type}${cd ? "&cd=1" : ""}`;
    const text = await this.limited(LIMITS.dnsTimeoutMs, async (signal) => {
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

  /**
   * Visits a homepage the way a browser would, reading status and headers only.
   * Every hop is checked again. Redirects to a different organisation are not followed.
   */
  async visit(startUrl: string): Promise<Visit> {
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
          return { kind: "refused", hops };
        }
        if (target.domain !== start.domain) return { kind: "elsewhere", hops, to: url };
        if (!this.canVisit(target.host)) return { kind: "refused", hops };
        const state = await this.addressState(target.host);
        if (state === "blocked") return { kind: "refused", hops };
        if (state === "none") return { kind: "no-address", hops };
        if (state === "error") return { kind: "error", hops };

        url.hash = "";
        const href = url.href;
        const res = await this.limited(LIMITS.siteTimeoutMs, (signal) =>
          this.fetcher(href, {
            method: "GET",
            headers: { "user-agent": USER_AGENT, accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8" },
            redirect: "manual",
            signal,
          }),
        );
        // The page itself is never read.
        await res.body?.cancel().catch(() => {});
        // Cloudflare answers 520-530 itself when it cannot reach a site.
        if (res.status >= 520 && res.status <= 530) return { kind: "error", hops };
        const hop: Hop = { url: href, status: res.status, headers: res.headers };
        hops.push(hop);
        const location = res.headers.get("location");
        if (![301, 302, 303, 307, 308].includes(res.status) || !location) return { kind: "page", hops, last: hop };
        url = new URL(location, url);
      }
    } catch {
      return { kind: "error", hops };
    }
    return { kind: "error", hops };
  }
}
