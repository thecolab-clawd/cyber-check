import { Client, type FetchLike } from "../src/net/client.ts";
import type { Mode } from "../src/config.ts";

type Dns = Record<string, string[] | "nxdomain" | "servfail" | "badsig" | "timeout" | "refused">;
type Site = { status?: number; headers?: Record<string, string>; fail?: boolean; body?: string | Uint8Array };

/** A pretend internet. Any name not listed has no records. */
export function world(dns: Dns, sites: Record<string, Site> = {}, opts: { ad?: boolean } = {}) {
  const visited: string[] = [];
  const looked: string[] = [];
  const types: Record<string, number> = { A: 1, SOA: 6, MX: 15, TXT: 16, AAAA: 28, DS: 43, CAA: 257 };
  const fetcher: FetchLike = async (url) => {
    const u = new URL(url);
    if (u.hostname === "cloudflare-dns.com") {
      const type = u.searchParams.get("type")!;
      const key = `${u.searchParams.get("name")} ${type}${u.searchParams.has("cd") ? " cd" : ""}`;
      looked.push(key);
      const r = dns[key];
      if (r === "timeout") throw new Error("timeout");
      if (r === "refused") return Response.json({ Status: 5 });
      if (r === "badsig") return Response.json({ Status: 2, Comment: ["EDE(9): DNSKEY Missing"] });
      if (r === "servfail") return Response.json({ Status: 2 });
      if (r === "nxdomain") return Response.json({ Status: 3 });
      return Response.json({ Status: 0, AD: opts.ad ?? false, Answer: (r ?? []).map((data) => ({ type: types[type], data })) });
    }
    visited.push(url);
    const s = sites[url];
    if (!s || s.fail) throw new Error("connection failed");
    return new Response((s.body ?? null) as BodyInit | null, { status: s.status ?? 200, headers: s.headers ?? {} });
  };
  return { fetcher, visited, looked, client: (mode: Mode = "production") => new Client(mode, fetcher) };
}

export const txt = (s: string) => `"${s}"`;
