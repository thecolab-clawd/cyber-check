// Runs the real rules against a made-up organisation and saves every event, so the example on the
// website always matches what the checker does. Run with: npm run example
import { readFileSync, writeFileSync } from "node:fs";
import type { ScanEvent } from "../src/checks/events.ts";
import { runChecks } from "../src/checks/run.ts";
import { loadFeeds } from "../src/feeds/store.ts";
import { Client, type FetchLike } from "../src/net/client.ts";
import { sendPictures, type PictureJob } from "../src/site/pictures.ts";

const NAME = "harbourlane-example.org.nz"; // swapped below for a reserved name nobody can own
const SHOWN = "harbourlane.example";
const TYPES: Record<string, number> = { A: 1, NS: 2, CNAME: 5, SOA: 6, MX: 15, TXT: 16, AAAA: 28, DS: 43, CAA: 257 };
const DNS: Record<string, string[]> = {
  [`SOA ${NAME}`]: ["ns1.example. admin.example. 1 1 1 1 1"],
  [`A ${NAME}`]: ["93.184.215.14"],
  [`TXT ${NAME}`]: ['"v=spf1 include:_spf.google.com ~all"'],
  "TXT _spf.google.com": ['"v=spf1 ip4:35.190.247.0/24 ~all"'],
  [`TXT _dmarc.${NAME}`]: [`"v=DMARC1; p=none; rua=mailto:reports@${NAME}"`],
  [`MX ${NAME}`]: ["1 smtp.google.com."],
  "A smtp.google.com": ["142.250.4.26"],
  [`NS ${NAME}`]: ["amy.ns.cloudflare.com.", "rob.ns.cloudflare.com."],
};
const PAGE = `<!doctype html><html lang="en-NZ"><head><title>Harbour Lane Community Trust</title><meta property="og:site_name" content="Harbour Lane Community Trust">
<meta name="generator" content="WordPress 6.8.1">
<link rel="stylesheet" href="https://${NAME}/wp-content/plugins/elementor/assets/css/frontend.min.css">
<link rel="stylesheet" href="https://${NAME}/wp-content/themes/astra/style.css">
<script src="https://${NAME}/wp-includes/js/jquery/jquery.min.js?ver=3.7.1"></script>
<script src="https://cdn.jsdelivr.net/npm/bootstrap@4.6.2/dist/js/bootstrap.min.js"></script>
<script async src="https://www.googletagmanager.com/gtag/js?id=G-EXAMPLE"></script></head>
<body><img class="custom-logo" src="https://${NAME}/logo.svg" alt="Harbour Lane"><img src="http://${NAME}/wp-content/uploads/hall.jpg" alt=""></body></html>`;

const fetcher: FetchLike = async (url) => {
  const u = new URL(url);
  if (u.hostname === "cloudflare-dns.com") {
    const type = u.searchParams.get("type")!, answers = DNS[`${type} ${u.searchParams.get("name")}`] ?? [];
    return Response.json({ Status: 0, AD: false, Answer: answers.map((data) => ({ type: TYPES[type], data })) });
  }
  if (u.pathname === "/logo.svg") return new Response(readFileSync("scripts/example/logo.svg"));
  if (u.pathname === "/favicon.ico") return new Response(null, { status: 404 });
  if (u.protocol === "http:") return new Response(null, { status: 301, headers: { location: `https://${NAME}/` } });
  const headers = new Headers({ "content-type": "text/html; charset=utf-8", "x-powered-by": "PHP/8.1.29", server: "nginx", "x-frame-options": "SAMEORIGIN" });
  headers.append("set-cookie", "visit=1; path=/");
  return new Response(PAGE, { headers });
};

const events: ScanEvent[] = [];
const feeds = await loadFeeds(undefined);
const client = new Client("production", fetcher, 25000, (n) => events.push({ t: "request", ...n, ms: 0 }));
const emit = (e: ScanEvent) => void events.push("ms" in e ? { ...e, ms: 0 } : e);
let job: PictureJob | null = null as PictureJob | null;
await runChecks(client, NAME, NAME, { mode: "production", feeds, now: new Date(feeds.attemptedAt), emit, seen: (j) => { job = j; } });
// A drawing of a made-up homepage. The source is scripts/example/home.html.
const browser = { quickAction: async () => new Response(readFileSync("scripts/example/home.webp")) };
if (job) await sendPictures(client, job, { browser, preview: false, emit, since: 0 });
writeFileSync("web/public/example.json", JSON.stringify(events).replaceAll(NAME, SHOWN));
console.log(`Saved ${events.length} events`);
