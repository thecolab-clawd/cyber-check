import { getDomain } from "tldts";
import { scanTokens } from "./html.ts";
import { CNAMES, GENERATORS, LIBRARIES, MAIL, NAMESERVERS, PLATFORM_HOSTS, PLUGINS, PRODUCTS, THEMES, type ProductId } from "./products.ts";
import type { Confidence, DnsInput, PageInput, RawDetection } from "./types.ts";
import { compareVersions, parseVersion } from "./versions.ts";
import { hideEmails } from "../net/tidy.ts";

const MAX_ASSETS = 1000;
const MAX_GENERATORS = 20;
const MAX_THIRD_PARTIES = 20;
const RANK: Record<Confidence, number> = { certain: 0, likely: 1, hint: 2 };
const HIDDEN_CHARS = /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\uffff]/g;
/** These builds have security fixes added by the Linux distribution, and only the web server's header says so. */
const RED_HAT_STYLE = /\((?:CentOS|CloudLinux|Red Hat|Rocky|AlmaLinux|Oracle|Amazon|Fedora)/i;

const SERVERS: Record<string, ProductId> = {
  nginx: "nginx", openresty: "openresty", apache: "apache", "microsoft-iis": "iis", litespeed: "litespeed", openssl: "openssl", php: "php",
  cloudflare: "cloudflare", netlify: "netlify", vercel: "vercel", "github.com": "github-pages", akamaighost: "akamai", akamainetstorage: "akamai",
  squarespace: "squarespace",
};
const POWERED: Record<string, ProductId> = {
  php: "php", "asp.net": "aspnet", "next.js": "nextjs", nuxt: "nuxt", "wp engine": "wp-engine", "craft cms": "craft-cms", "wp rocket": "wp-rocket",
};
const HEADERS: [string, ProductId][] = [
  ["cf-ray", "cloudflare"], ["x-nf-request-id", "netlify"], ["x-vercel-id", "vercel"], ["x-github-request-id", "github-pages"],
  ["x-fastly-request-id", "fastly"], ["x-amz-cf-id", "cloudfront"], ["x-akamai-transformed", "akamai"], ["wpe-backend", "wp-engine"],
  ["ki-cache-type", "kinsta"], ["x-kinsta-cache", "kinsta"], ["x-pantheon-styx-hostname", "pantheon"], ["x-wix-request-id", "wix"],
  ["x-hs-hub-id", "hubspot"], ["x-shopify-stage", "shopify"], ["x-aspnet-version", "aspnet"], ["x-drupal-cache", "drupal"],
  ["x-drupal-dynamic-cache", "drupal"], ["x-litespeed-cache", "litespeed"],
];

const VERSION = "(\\d{1,3}(?:\\.\\d{1,5}){0,3}(?:-(?:alpha|beta|rc)[.\\d]{0,6})?)";
const VERSION_DIR = new RegExp(`^v?${VERSION}$`);
const LIBRARY_FILES = LIBRARIES.map(([id, names, dirs]) => ({
  id, dirs,
  file: new RegExp(`^(?:${names})(?:[-.]v?${VERSION})?(?:[.-](?:slim|bundle|all|core|global|prod|production|development|runtime|custom)){0,3}(?:\\.min)?(?:\\.[0-9a-f]{6,32})?\\.(?:js|css)$`, "i"),
}));

/** Safe to show: one line, no control or direction-changing characters, 120 characters at most. */
const tidy = (s: string, max = 120) =>
  hideEmails(s.slice(0, 1000).replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, "")).replace(HIDDEN_CHARS, " ").replace(/\s+/g, " ").trim().slice(0, max).replace(/[\ud800-\udbff]$/, "");
const under = (host: string, suffix: string) => host === suffix || host.endsWith(`.${suffix}`);
const dnsName = (s: string) => s.trim().toLowerCase().replace(/\.$/, "");
const own = <T>(table: Record<string, T>, key: string): T | undefined => (Object.hasOwn(table, key) ? table[key] : undefined);

class Findings {
  private readonly byId = new Map<ProductId, RawDetection>();

  /** The most certain sighting wins. Between equals, the older version does, since that is the one to act on. */
  add(id: ProductId, confidence: Confidence, evidence: string, version?: string | null, managed?: boolean): void {
    const v = version && confidence !== "hint" ? tidy(version, 40) : "";
    const seen = v && parseVersion(v) ? v : null;
    const line = tidy(evidence);
    const old = this.byId.get(id);
    // Any site can borrow a file from a platform. Weebly is the exception, because its files are all it shows.
    const fileOnly = evidence.startsWith("File: ") && id !== "weebly";
    if (old && !fileOnly) delete old.fileOnly;
    if (!old) {
      const [name, kind, byProvider] = PRODUCTS[id];
      this.byId.set(id, { id, name, kind, confidence, evidence: [line], version: seen, managed: managed ?? byProvider, ...(fileOnly ? { fileOnly: true as const } : {}) });
      return;
    }
    const better = seen !== null && (old.version === null || RANK[confidence] < RANK[old.confidence] ||
      (confidence === old.confidence && (compareVersions(seen, old.version) ?? 0) < 0));
    if (better) old.version = seen;
    if (RANK[confidence] < RANK[old.confidence]) old.confidence = confidence;
    if (managed === false) old.managed = false;
    if (old.evidence.includes(line)) return;
    // The first line is always the one the version came from.
    if (better) old.evidence.unshift(line);
    else old.evidence.push(line);
    old.evidence.length = Math.min(old.evidence.length, 4);
  }
  get(id: ProductId): RawDetection | undefined { return this.byId.get(id); }
  all(): RawDetection[] { return [...this.byId.values()]; }
}

function readHeaders(h: Headers, f: Findings): void {
  const server = (h.get("server") ?? "").slice(0, 400);
  for (const token of server.replace(/\([^()]*\)/g, " ").split(/[\s,]+/)) {
    const [name = "", version] = token.split("/", 2);
    const id = own(SERVERS, name.toLowerCase());
    if (id) f.add(id, "certain", `Server header: ${server}`, version);
  }
  for (const part of (h.get("x-powered-by") ?? "").slice(0, 400).split(",")) {
    const [name = "", version] = part.trim().split("/", 2);
    const id = own(POWERED, name.toLowerCase());
    if (!id) continue;
    f.add(id, "certain", `X-Powered-By header: ${part.trim()}`, version);
    // Debian and Ubuntu builds of PHP can show a plain version, so the web server's label is the only clue.
    if (id === "php" && (RED_HAT_STYLE.test(server) || /\((?:Debian|Ubuntu|Raspbian)/i.test(server))) f.add(id, "certain", `Server header: ${server}`);
  }
  for (const [name, id] of HEADERS) if (h.has(name)) f.add(id, "likely", `${name} header is present`);
  if (/^shopify$/i.test(h.get("powered-by") ?? "")) f.add("shopify", "certain", "Powered-By header: Shopify");
  if (/^cache-[a-z]{3}/i.test(h.get("x-served-by") ?? "") && /varnish/i.test(h.get("via") ?? "")) f.add("fastly", "likely", "X-Served-By header names a Fastly server");
  const generator = h.get("x-generator");
  if (generator) readGenerator(generator, "X-Generator header", f);
  if ((h.get("link") ?? "").slice(0, 4000).includes('rel="https://api.w.org/"')) f.add("wordpress", "likely", "Link header: https://api.w.org/");
}

function readGenerator(content: string, where: string, f: Findings): void {
  const text = tidy(content, 300);
  for (const [pattern, id] of GENERATORS) {
    const m = pattern.exec(text);
    if (m) return f.add(id, "certain", `${where}: ${text}`, m[1]);
  }
}

function readComment(raw: string, f: Findings): void {
  const text = raw.slice(0, 300).trim();
  const yoast = /^This site is optimized with the Yoast SEO (?:Premium )?plugin(?: v(\S{1,30}))?/.exec(text);
  if (yoast) f.add("yoast", "certain", `Page comment: ${text}`, /\(Yoast SEO v([^\s)]{1,30})\)/.exec(text)?.[1] ?? yoast[1]);
  else if (text === "This is Squarespace.") f.add("squarespace", "certain", `Page comment: ${text}`);
  else if (text === "Website made on Rocketspark") f.add("rocketspark", "certain", `Page comment: ${text}`);
}

function readScript(text: string, f: Findings): void {
  if (text.includes("googletagmanager.com/gtm.js")) f.add("google-tag-manager", "certain", "Page script loads googletagmanager.com/gtm.js");
  if (text.includes("google-analytics.com/analytics.js")) f.add("google-analytics", "certain", "Page script loads google-analytics.com/analytics.js");
  if (text.includes("connect.facebook.net/") && text.includes("/fbevents.js")) f.add("meta-pixel", "certain", "Page script loads connect.facebook.net fbevents.js");
}

function readLibrary(url: URL, segments: string[], f: Findings): void {
  const file = segments.at(-1)!;
  if (file.length > 100) return;
  for (const lib of LIBRARY_FILES) {
    const m = lib.file.exec(file);
    const awesome = lib.id === "font-awesome" && /^all(?:\.min)?\.(?:js|css)$/.test(file);
    if (!m && !awesome) continue;
    let version = m?.[1] ?? null;
    let folder = false;
    for (let i = 0; i < segments.length - 1; i++) {
      const [pkg = "", tag] = segments[i]!.split("@", 2);
      if (!lib.dirs.includes(pkg)) continue;
      folder = true;
      version ??= VERSION_DIR.exec(tag ?? segments[i + 1]!)?.[1] ?? null;
    }
    if (awesome && url.hostname === "use.fontawesome.com" && segments[0] === "releases") {
      folder = true;
      version ??= VERSION_DIR.exec(segments[1] ?? "")?.[1] ?? null;
    }
    if (!m && !folder) continue;
    // A library served from the platform's own address is the platform's to update.
    const platform = PLATFORM_HOSTS.some(([host]) => under(url.hostname, host));
    return f.add(lib.id, "likely", `File: ${url.hostname}${url.pathname}`, version, platform);
  }
}

/** Folders that hold other people's code inside a plugin or theme, where "ver" is that code's version. */
const BORROWED = /\/(?:libs?|vendors?|third-party|node_modules|packages)\//i;
const BUNDLED: [RegExp, ProductId][] = [
  [/\/wp-includes\/js\/jquery\/jquery(?:\.min)?\.js$/, "jquery"],
  [/\/wp-includes\/js\/jquery\/jquery-migrate(?:\.min)?\.js$/, "jquery-migrate"],
  [/\/wp-includes\/js\/jquery\/ui\/core(?:\.min)?\.js$/, "jquery-ui"],
];

function readPage(page: PageInput & { html: string }, f: Findings): string[] {
  const start = new URL(page.url);
  let base = start;
  let baseSet = false;
  const orgs = new Map<string, string>();
  const org = (host: string) => {
    let o = orgs.get(host);
    if (o === undefined) orgs.set(host, (o = getDomain(host, { allowPrivateDomains: true }) ?? host));
    return o;
  };
  const home = org(start.hostname);
  const resolve = (value: string | undefined): URL | null => {
    if (!value || value.length > 4096) return null;
    try {
      const u = new URL(value, base);
      return u.protocol === "https:" || u.protocol === "http:" ? u : null;
    } catch {
      return null;
    }
  };
  const thirdParties = new Set<string>();
  const addOns = new Map<ProductId, { path: string; versions: Set<string>; theme: boolean }>();
  const coreVersions = new Set<string>();
  let assets = 0;
  let generators = 0;

  for (const t of scanTokens(page.html)) {
    if (t.kind === "comment") { readComment(t.text, f); continue; }
    if (t.kind === "raw") { if (t.name === "script") readScript(t.text, f); continue; }
    const { name, attrs } = t;
    if (name === "base" && !baseSet && attrs.has("href")) { const b = resolve(attrs.get("href")); if (b && b.href.length <= 1024) base = b; baseSet = true; }
    if (name === "meta" && attrs.get("name")?.toLowerCase() === "generator" && generators++ < MAX_GENERATORS) readGenerator(attrs.get("content") ?? "", "Generator tag", f);
    if (name === "html" && attrs.has("data-wf-site")) f.add("webflow", "likely", "Page tag: data-wf-site");
    if (name === "astro-island") f.add("astro", "likely", "Page tag: astro-island");
    if (attrs.size) {
      const id = attrs.get("id");
      if (id === "__NEXT_DATA__") f.add("nextjs", "likely", "Page tag id: __NEXT_DATA__");
      else if (id === "__nuxt") f.add("nuxt", "likely", "Page tag id: __nuxt");
      else if (id === "___gatsby") f.add("gatsby", "likely", "Page tag id: ___gatsby");
      if (attrs.has("ng-version")) f.add("angular", "certain", `Page tag: ng-version ${attrs.get("ng-version")}`, attrs.get("ng-version"));
      if (attrs.has("ng-app")) f.add("angularjs", "likely", "Page tag: ng-app");
      if (attrs.has("data-reactroot")) f.add("react", "likely", "Page tag: data-reactroot");
      if (attrs.has("data-v-app")) f.add("vue", "likely", "Page tag: data-v-app");
    }

    const rel = attrs.get("rel")?.toLowerCase().split(/\s+/) ?? [];
    if (name === "link" && rel.includes("https://api.w.org/") && org(resolve(attrs.get("href"))?.hostname ?? "") === home) {
      f.add("wordpress", "likely", "Link tag: https://api.w.org/");
    }
    const loads = name === "script" || (name === "link" && rel.some((r) => r === "stylesheet" || r === "preload" || r === "modulepreload"));
    if ((!loads && name !== "img" && name !== "iframe") || assets >= MAX_ASSETS) continue;
    assets++; // counted even when the address makes no sense, so a page of junk can't keep us busy
    const url = resolve(attrs.get(name === "link" ? "href" : "src"));
    if (!url) continue;
    const host = url.hostname;
    const ours = org(host) === home;
    if ((name === "script" || name === "iframe") && !ours && thirdParties.size < MAX_THIRD_PARTIES) thirdParties.add(host);
    if (name === "iframe") continue;
    const path = url.pathname;
    const where = `File: ${path}`;
    if (ours && /\/wp-(?:content|includes)\//.test(path)) {
      f.add("wordpress", "likely", where);
      const ver = url.searchParams.get("ver") ?? "";
      if (/\/wp-includes\/css\/dist\/block-library\/style(?:\.min)?\.css$/.test(path) && /^\d{1,2}\.\d{1,2}(?:\.\d{1,3})?$/.test(ver)) {
        coreVersions.add(ver);
        f.add("wordpress", "likely", `${where}?ver=${ver}`, ver);
      }
      const add = /\/wp-content\/(plugins|themes)\/([^/]{1,80})\//.exec(path);
      const theme = add?.[1] === "themes";
      const id = add && own(theme ? THEMES : PLUGINS, add[2]!.toLowerCase());
      if (id) {
        const entry = addOns.get(id) ?? { path: where, versions: new Set<string>(), theme };
        addOns.set(id, entry);
        const itsOwn = theme ? /\/themes\/[^/]+\/style(?:-static)?(?:\.min)?\.css$/.test(path) : !BORROWED.test(path);
        if (itsOwn && add[2] !== "elementor-pro" && /^\d{1,3}(?:\.\d{1,4}){1,3}$/.test(ver)) entry.versions.add(ver);
      }
    }
    if (!loads) continue;
    const bundled = ours ? BUNDLED.find(([p]) => p.test(path)) : undefined;
    if (bundled) {
      const ver = url.searchParams.get("ver") ?? "";
      f.add(bundled[1], "likely", `${where}${ver ? `?ver=${ver}` : ""}`, /^[1-4]\.\d{1,2}(?:\.\d{1,2})?(?:-wp)?$/.test(ver) ? ver : null);
      continue;
    }
    if (ours && path.includes("/wp-includes/")) continue; // the rest of WordPress's own files
    if (path.includes("/_next/static/")) f.add("nextjs", "likely", where);
    if (ours && path.includes("/_nuxt/")) f.add("nuxt", "likely", where);
    if (ours && path.startsWith("/_astro/")) f.add("astro", "likely", where);
    if (ours && /^\/(?:_resources|resources)\/(?:themes|vendor\/silverstripe)\//.test(path)) f.add("silverstripe", "hint", where);
    if (ours && /^\/core\/(?:misc|assets\/vendor)\//.test(path)) f.add("drupal", "likely", where);
    if (ours && /^\/media\/(?:system\/js\/core|vendor\/joomla-custom-elements\/)/.test(path)) f.add("joomla", "likely", where);
    if ((ours && path.startsWith("/cdn/shop/")) || (host === "cdn.shopify.com" && path.startsWith("/s/files/"))) f.add("shopify", "likely", `File: ${host}${path}`);
    for (const [suffix, id] of PLATFORM_HOSTS) if (under(host, suffix)) f.add(id, "likely", `File: ${host}${path}`);
    if (host === "www.googletagmanager.com" && path === "/gtag/js" && /^G-/.test(url.searchParams.get("id") ?? "")) f.add("google-analytics", "certain", `File: ${host}${path}`);
    if (host === "www.googletagmanager.com" && path === "/gtm.js") f.add("google-tag-manager", "certain", `File: ${host}${path}`);
    if (under(host, "google-analytics.com") && /^\/(?:analytics|ga)\.js$/.test(path)) f.add("google-analytics", "certain", `File: ${host}${path}`);
    const segments = path.split("/", 40).filter(Boolean);
    if (segments.length) readLibrary(url, segments, f);
  }

  // WordPress stamps its own version on files that don't give one, so an add-on's version only counts
  // when we know WordPress's version and this isn't it.
  const core = f.get("wordpress")?.version;
  if (core) coreVersions.add(core);
  for (const [id, a] of addOns) {
    const versions = [...a.versions].filter((v) => !coreVersions.has(v));
    const version = coreVersions.size && versions.length === 1 ? versions[0]! : null;
    f.add(id, "likely", version ? `${a.path}?ver=${version}` : a.path, version);
  }
  return [...thirdParties];
}

function readDns(dns: DnsInput, f: Findings): void {
  for (const record of dns.mx.slice(0, 50)) {
    const host = dnsName(record.trim().split(/\s+/).at(-1) ?? "");
    const hit = MAIL.find(([suffix]) => under(host, suffix));
    if (hit) f.add(hit[1], "likely", `MX record: ${host}`);
  }
  for (const record of dns.ns.slice(0, 50)) {
    const host = dnsName(record).slice(0, 253);
    const hit = NAMESERVERS.find(([pattern]) => pattern.test(host));
    if (hit) f.add(hit[1], "likely", `NS record: ${host}`);
  }
  for (const record of dns.cname.slice(0, 20)) {
    const host = dnsName(record);
    const hit = CNAMES.find(([suffix]) => under(host, suffix));
    if (hit) f.add(hit[1], "likely", `CNAME record: ${host}`);
  }
  for (const record of dns.txt.slice(0, 100)) {
    const text = record.slice(0, 2000).toLowerCase();
    if (!text.startsWith("v=spf1 ")) continue;
    const parts = text.split(/\s+/);
    // Being allowed to send isn't proof of where the mailboxes are.
    if (parts.includes("include:_spf.google.com") && !f.get("google-workspace")) f.add("google-workspace", "hint", "SPF record: include:_spf.google.com");
    if (parts.includes("include:spf.protection.outlook.com") && !f.get("microsoft-365")) f.add("microsoft-365", "hint", "SPF record: include:spf.protection.outlook.com");
  }
}

/** Uses only what was already fetched. Makes no requests. */
export function detectSoftware(page: PageInput | null, dns: DnsInput): { found: RawDetection[]; thirdParties: string[] } {
  const f = new Findings();
  let thirdParties: string[] = [];
  if (page) {
    readHeaders(page.headers, f);
    if (page.html !== null) thirdParties = readPage({ ...page, html: page.html }, f);
  }
  readDns(dns, f);
  const found = f.all();
  // On a hosted platform, the server and language underneath are the platform's to update too.
  // A site can run its own system and still borrow a file from one of those platforms.
  const ownSystem = found.some((d) => d.kind === "cms" && !d.managed && d.confidence !== "hint" && !(d.id === "wordpress" && f.get("wordpress-com")));
  if (!ownSystem && found.some(isPlatform)) {
    for (const d of found) if (d.kind === "server" || d.kind === "language" || d.kind === "framework" || (d.id === "wordpress" && f.get("wordpress-com"))) d.managed = true;
  }
  return { found, thirdParties };
}

/** A hosted website service that does the updating itself. */
export const isPlatform = (d: RawDetection): boolean =>
  d.managed && d.confidence !== "hint" && !d.fileOnly && (d.kind === "builder" || d.kind === "shop" || d.id === "hubspot");
