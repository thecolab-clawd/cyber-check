import { describe, expect, it } from "vitest";
import type { Cycle, Feeds } from "../src/feeds/types.ts";
import { detectSoftware } from "../src/software/detect.ts";
import { scanTags } from "../src/software/html.ts";
import type { Detected, DnsInput, RawDetection } from "../src/software/types.ts";
import { assess, compareVersions, parseVersion, softwareFinding } from "../src/software/versions.ts";

const NOW = new Date("2026-12-22T00:00:00Z");
const NO_DNS: DnsInput = { mx: [], ns: [], txt: [], cname: [] };
const look = (html: string | null, headers: Record<string, string> = {}, dns: Partial<DnsInput> = {}) =>
  detectSoftware({ url: "https://www.kauri.org.nz/", headers: new Headers(headers), html }, { ...NO_DNS, ...dns });
const ids = (...args: Parameters<typeof look>) => look(...args).found.map((d) => d.id).sort();
const get = (id: string, ...args: Parameters<typeof look>) => look(...args).found.find((d) => d.id === id);
const gen = (content: string) => `<meta name="generator" content="${content}">`;

const line = (cycle: string, latest: string | null, eol: Cycle["eol"] = null): Cycle => ({ cycle, latest, latestDate: null, eol });
const product = (id: string, cycles: Cycle[], fetchedAt = "2026-12-21T00:00:00Z") => ({ source: { name: "endoflife.date", url: `https://endoflife.date/${id}` }, fetchedAt, cycles });
const feeds = (fetchedAt?: string): Feeds => ({
  version: 1, attemptedAt: "2026-12-21T00:00:00Z", articles: [], sources: [],
  products: {
    php: product("php", [line("8.5", "8.5.14", "2029-12-31"), line("8.2", "8.2.37", "2026-12-31"), line("8.1", "8.1.34", "2025-12-31")], fetchedAt),
    wordpress: product("wordpress", [line("7.2", "7.2"), line("7.1", "7.1.5"), line("6.8", "6.8.13"), line("4.0", "4.0.38", "2022-12-01")], fetchedAt),
    drupal: product("drupal", [line("11.5", "11.5.1", "2027-08-18"), line("10.6", "10.6.24", "2026-12-11"), line("10.5", "10.5.12", "2026-07-01"), line("7", "7.103", "2025-01-05")], fetchedAt),
    silverstripe: product("silverstripe", [line("6.3", "6.3.0", "2027-10-31"), line("5.4", "5.4.0", "2027-04-30"), line("4.13", "4.13.0", "2025-04-30")], fetchedAt),
    jquery: product("jquery", [line("4", "4.1.0"), line("3", "3.8.0"), line("2", "2.2.4", true), line("1", "1.12.4", true)], fetchedAt),
    nginx: product("nginx", [line("1.31", "1.31.11"), line("1.18", "1.18.0", "2021-04-20")], fetchedAt),
    openssl: product("openssl", [line("1.0.2", "1.0.2u", "2019-12-31")], fetchedAt),
    apache: product("apache-http-server", [line("2.4", "2.4.72")], fetchedAt),
  },
});
const raw = (id: string, version: string | null, over: Partial<RawDetection> = {}): RawDetection =>
  ({ id, name: id, kind: "server", confidence: "certain", evidence: ["Server header"], version, managed: false, ...over });
const judge = (id: string, version: string | null, over?: Partial<RawDetection>, f: Feeds | null = feeds()) => assess(raw(id, version, over), f, NOW);

describe("scanTags", () => {
  const tags = (html: string) => [...scanTags(html)];
  it("reads names, quoted, unquoted, empty and repeated attributes", () => {
    const [t] = tags(`<IMG SRC='a.png' alt=hi  hidden src="b.png" data-x = "1>2"/>`);
    expect(t!.name).toBe("img");
    expect([...t!.attrs]).toEqual([["src", "a.png"], ["alt", "hi"], ["hidden", ""], ["data-x", "1>2"]]);
  });
  it("decodes entities in values", () => {
    expect(tags(`<a href="http&#58;//x.nz/?a=1&amp;b=2&#x26;&nope;">`)[0]!.attrs.get("href")).toBe("http://x.nz/?a=1&b=2&&nope;");
  });
  it("skips comments, script contents, noscript and closing tags", () => {
    expect(tags(`<!-- <img src=a> --><script>"<img src=b>"</script><noscript><img src=c></noscript></p><!-->< p><!doctype html><b>`).map((t) => t.name))
      .toEqual(["script", "noscript", "b"]);
  });
  it("drops a tag that never finishes", () => {
    expect(tags(`<b><img src="never closed><p>`).map((t) => t.name)).toEqual(["b"]);
    expect(tags("<b><!-- open <i>").map((t) => t.name)).toEqual(["b"]);
  });
});

describe("hostile pages", () => {
  const N = 512 * 1024;
  const fill = (s: string) => s.repeat(Math.ceil(N / s.length)).slice(0, N);
  const cases: Record<string, string> = {
    "only <": fill("<"), "open tags": fill("<a "), "open comments": fill("<!--"), "open scripts": fill("<script>"), "open bold tags": fill("<b>"), "closing scripts": fill("<script></script"),
    "equals signs": `<a ${fill("=")}`, "open quotes": fill(`<a b="`), "one megabyte value": `<img src="${"a".repeat(2 * N)}">`, "many attributes": `<a ${fill("a ")}>`,
    "ampersands": `<img src="${fill("&#")}">`, "dashes": `<!--${fill("-")}`, "long file": `<script src="/${fill("jquery-1.")}"></script>`,
    "slashes": `<script src="${fill("/wp-content/plugins/")}"></script>`, "many scripts": fill("<script src=/a/b/jquery.js></script>"), "generators": fill(gen("WordPress 6.")),
    "generator spaces": gen(fill("Drupal ")), "many links": fill("<link rel=stylesheet href=/themes/x>"), "spaces": `<a${fill(" ")}`,
  };
  look(gen("WordPress 6.8")); // warm up
  it.each(Object.entries(cases))("%s finishes quickly", (_, html) => {
    // The best of three, so a busy machine doesn't fail the test.
    const times = [1, 2, 3].map(() => {
      const start = performance.now();
      look(html);
      return performance.now() - start;
    });
    expect(Math.min(...times)).toBeLessThan(200);
  });
  it("cleans and shortens evidence", () => {
    const d = get("wordpress", gen(`WordPress 6.8.1`) + `<script src="/${"x".repeat(300)}/wp-includes/a.js"></script>`)!;
    expect(d.evidence.every((e) => e.length <= 120)).toBe(true);
    const j = get("joomla", gen("Joomla! \u202Eevil\u0007\n<b>"))!;
    expect(j.evidence[0]).toBe("Generator tag: Joomla! evil <b>");
  });
  it("limits other companies' addresses to 20", () => {
    expect(look(Array.from({ length: 60 }, (_, i) => `<script src="https://a.site${i}.com/x.js"></script>`).join("")).thirdParties).toHaveLength(20);
  });
  it("survives strange addresses", () => {
    expect(look(`<base href="::"><script src="https://["></script><script src="data:,x"></script><script src="javascript:x"></script><meta name=generator>`)).toEqual({ found: [], thirdParties: [] });
  });
});

describe("site software", () => {
  const wp = `${gen("WordPress 6.8.1")}<link rel="stylesheet" href="/wp-includes/css/dist/block-library/style.min.css?ver=6.8.1">
    <script src="https://www.kauri.org.nz/wp-includes/js/jquery/jquery.min.js?ver=3.7.1"></script>
    <script src="/wp-includes/js/jquery/jquery-migrate.min.js?ver=3.4.1"></script>
    <script src="/wp-content/plugins/contact-form-7/includes/js/index.js?ver=5.9.8"></script>
    <script src="/wp-content/plugins/js_composer/a.js?ver=6.8.1"></script>
    <link rel=stylesheet href="/wp-content/themes/Divi/style.css?ver=4.27.4">`;
  it("reads WordPress, its bundled jQuery, plugins and themes", () => {
    expect(get("wordpress", wp)).toMatchObject({ version: "6.8.1", confidence: "certain", managed: false });
    expect(get("jquery", wp)).toMatchObject({ version: "3.7.1", confidence: "likely" });
    expect(get("jquery-migrate", wp)?.version).toBe("3.4.1");
    expect(get("contact-form-7", wp)).toMatchObject({ version: "5.9.8", confidence: "likely" });
    expect(get("divi", wp)).toMatchObject({ version: "4.27.4", kind: "theme" });
  });
  it("doesn't mistake WordPress's version for a plugin's", () => {
    expect(get("wpbakery", wp)?.version).toBeNull();
    expect(get("contact-form-7", `<script src="/wp-content/plugins/contact-form-7/a.js?ver=6.8.1"></script>`)?.version).toBeNull();
  });
  it("ignores the version of a library inside a plugin, and plugins that disagree with themselves", () => {
    const core = gen("WordPress 6.8.1");
    expect(get("elementor", `${core}<script src="/wp-content/plugins/elementor/assets/lib/swiper/swiper.min.js?ver=8.4.5"></script>`)?.version).toBeNull();
    expect(get("woocommerce", `${core}<script src="/wp-content/plugins/woocommerce/a.js?ver=9.1.0"></script><script src="/wp-content/plugins/woocommerce/b.js?ver=2.1.4"></script>`)?.version).toBeNull();
  });
  it("finds WordPress without a generator, and its version from a core file", () => {
    expect(get("wordpress", `<img src="/wp-content/uploads/a.jpg">`)).toMatchObject({ confidence: "likely", version: null });
    expect(get("wordpress", `<link rel=stylesheet href="/wp-includes/css/dist/block-library/style.min.css?ver=6.7">`)?.version).toBe("6.7");
    expect(get("wordpress", null, { link: '<https://www.kauri.org.nz/wp-json/>; rel="https://api.w.org/"' })).toBeDefined();
  });
  it("reads Yoast from its own comment", () => {
    expect(get("yoast", "<!-- This site is optimized with the Yoast SEO plugin v29.1 - https://yoast.com/ -->")?.version).toBe("29.1");
    expect(get("yoast", "<!-- This site is optimized with the Yoast SEO Premium plugin v27.3 (Yoast SEO v27.2) - https://yoast.com/ -->")?.version).toBe("27.2");
  });
  it.each<[string, string, string | null]>([
    ["drupal", "Drupal 10 (https://www.drupal.org)", "10"], ["joomla", "Joomla! - Open Source Content Management", null],
    ["silverstripe", "Silverstripe CMS 5.4", "5.4"], ["silverstripe", "SilverStripe - http://silverstripe.org", null], ["silverstripe", "Silverstripe CMS", null],
    ["ghost", "Ghost 6.84", "6.84"], ["elementor", "Elementor 3.21.0; features: x; settings: css_print_method-external", "3.21.0"],
    ["woocommerce", "WooCommerce 9.3.3", "9.3.3"], ["slider-revolution", "Powered by Slider Revolution 6.5.8 - responsive", "6.5.8"],
    ["gatsby", "Gatsby 4.24.6", "4.24.6"], ["astro", "Astro v7.5.1", "7.5.1"], ["hugo", "Hugo 0.119.0", "0.119.0"], ["jekyll", "Jekyll v3.10.0", "3.10.0"],
  ])("%s from its generator tag: %s", (id, content, version) => {
    expect(get(id, gen(content))).toMatchObject({ version, confidence: "certain", managed: false });
  });
  it.each<[string, string, Record<string, string>]>([
    ["squarespace", "<!-- This is Squarespace. -->", {}], ["squarespace", "", { server: "Squarespace" }], ["wix", gen("Wix.com Website Builder"), {}],
    ["shopify", "", { "powered-by": "Shopify" }], ["shopify", `<script src="/cdn/shop/t/8/assets/constants.js"></script>`, {}],
    ["webflow", `<html data-wf-site="65a">`, {}], ["weebly", `<script src="//cdn2.editmysite.com/js/site/main.js"></script>`, {}],
    ["rocketspark", "<!-- Website made on Rocketspark -->", {}], ["hubspot", gen("HubSpot"), {}],
    ["godaddy-builder", gen("Starfield Technologies; Go Daddy Website Builder 8.0.0000"), {}], ["wordpress-com", gen("WordPress.com"), {}],
  ])("%s is managed by its provider", (id, html, headers) => {
    expect(get(id, html, headers)).toMatchObject({ managed: true, version: null });
  });
  it("treats what runs under a hosted platform as the platform's", () => {
    const html = `<!-- Website made on Rocketspark --><script src="https://cdn.rocketspark.com/jquery-1.7.2.min.js?v=1"></script>`;
    expect(look(html, { server: "nginx" }).found.every((d) => d.managed)).toBe(true);
  });
  it("finds JavaScript frameworks only from what the page shows", () => {
    expect(ids(`<script id="__NEXT_DATA__" type="application/json">{}</script>`)).toEqual(["nextjs"]);
    expect(ids(`<div id="__nuxt">`)).toEqual(["nuxt"]);
    expect(ids(`<div data-reactroot><p data-v-app>`)).toEqual(["react", "vue"]);
    expect(get("angular", `<app-root ng-version="17.3.1">`)?.version).toBe("17.3.1");
  });
  it("finds analytics", () => {
    expect(ids(`<script src="https://www.googletagmanager.com/gtag/js?id=G-ABC"></script><script>x='https://www.googletagmanager.com/gtm.js?id='</script>
      <script>t.src=v}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js')</script>`)).toEqual(["google-analytics", "google-tag-manager", "meta-pixel"]);
  });
});

describe("libraries", () => {
  it.each<[string, string, string | null]>([
    ["jquery", "https://code.jquery.com/jquery-3.6.0.min.js", "3.6.0"], ["jquery", "https://ajax.googleapis.com/ajax/libs/jquery/1.12.4/jquery.min.js", "1.12.4"],
    ["jquery", "https://cdn.jsdelivr.net/npm/jquery@3.7.1/dist/jquery.slim.min.js", "3.7.1"], ["jquery", "/js/jquery.min.js?ver=6.8.1", null],
    ["jquery", "/js/jquery-latest.js", null],
    ["jquery-ui", "https://code.jquery.com/ui/1.12.1/jquery-ui.min.js", "1.12.1"], ["jquery-migrate", "/js/jquery-migrate-1.4.1.min.js", "1.4.1"],
    ["bootstrap", "https://cdn.jsdelivr.net/npm/bootstrap@5.3.2/dist/js/bootstrap.bundle.min.js", "5.3.2"],
    ["bootstrap", "https://maxcdn.bootstrapcdn.com/bootstrap/3.3.7/js/bootstrap.min.js", "3.3.7"],
    ["font-awesome", "https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/js/all.min.js", "6.5.1"],
    ["font-awesome", "https://use.fontawesome.com/releases/v5.15.4/js/all.js", "5.15.4"],
    ["angularjs", "https://ajax.googleapis.com/ajax/libs/angularjs/1.8.2/angular.min.js", "1.8.2"],
  ])("%s from %s", (id, src, version) => {
    const d = get(id, `<script src="${src}"></script>`);
    if (src.includes("latest")) expect(d).toBeUndefined();
    else expect(d).toMatchObject({ version, confidence: "likely" });
  });
  it("doesn't mistake an add-on for the library", () => {
    expect(ids(`<script src="/js/jquery.validate-1.19.5.min.js"></script><script src="/js/bootstrap-datepicker-1.9.0.min.js"></script><script src="/js/all.min.js"></script><script src="/js/jquery.cookie.js"></script>`)).toEqual([]);
  });
  it("keeps the oldest when a page loads two", () => {
    const html = `<script src="/wp-includes/js/jquery/jquery.min.js?ver=3.7.1"></script><script src="https://code.jquery.com/jquery-1.8.3.min.js"></script>`;
    const d = get("jquery", html)!;
    expect(d.version).toBe("1.8.3");
    expect(d.evidence[0]).toContain("code.jquery.com");
  });
});

describe("false alarms", () => {
  it("ignores visible text, links, other sites' files and quoted comments", () => {
    expect(ids(`<p>Powered by WordPress 4.0 and jQuery 1.2, PHP/5.3</p><a href="https://wordpress.org/wp-content/plugins/elementor/">Joomla!</a>
      <img src="https://other.example.com/wp-content/uploads/a.png"><!-- moved from Drupal 7; <meta name="generator" content="Joomla! 1.5"> -->
      <!-- We chose this because "This is Squarespace." looked nice --><textarea>${gen("WordPress 4.0")}</textarea>
      <script>var help = '${gen("Drupal 7 (http://drupal.org)")}';</script><meta name="description" content="WordPress 5.0">
      <img src="https://cdn.shopify.com/s/files/1/a.png"><a href="https://www.wix.com">x</a>`)).toEqual([]);
  });
  it("ignores generators that only mention a product", () => {
    expect(ids(gen("Better than WordPress 6.8") + gen("WordPress themes by Kiwi") + gen("Drupal 10"))).toEqual([]);
  });
});

describe("headers", () => {
  it("reads each part of a Server header", () => {
    const h = { server: "Apache/2.4.6 (CentOS) OpenSSL/1.0.2k-fips mod_fcgid/2.3.9 PHP/5.4.16" };
    expect(ids(null, h)).toEqual(["apache", "openssl", "php"]);
    expect(get("openssl", null, h)?.version).toBe("1.0.2k-fips");
    expect(get("apache", null, h)).toMatchObject({ version: "2.4.6", confidence: "certain" });
  });
  it("reads PHP, IIS, ASP.NET and LiteSpeed", () => {
    expect(get("php", null, { "x-powered-by": "PHP/8.1.2-1ubuntu2.22" })?.version).toBe("8.1.2-1ubuntu2.22");
    expect(ids(null, { server: "Microsoft-IIS/10.0", "x-powered-by": "ASP.NET", "x-aspnet-version": "4.0.30319" })).toEqual(["aspnet", "iis"]);
    expect(get("aspnet", null, { "x-aspnet-version": "4.0.30319" })?.version).toBeNull();
    expect(ids(null, { server: "LiteSpeed" })).toEqual(["litespeed"]);
    expect(ids(null, { server: "nginxish/1.0 Apache-Coyote/1.1", "x-powered-by": "PHPish/1" })).toEqual([]);
  });
  it("reads hosts and networks", () => {
    expect(ids(null, { server: "cloudflare", "cf-ray": "x" })).toEqual(["cloudflare"]);
    expect(ids(null, { server: "Netlify" })).toEqual(["netlify"]);
    expect(ids(null, { "x-vercel-id": "syd1::x" })).toEqual(["vercel"]);
    expect(ids(null, { server: "GitHub.com", via: "1.1 varnish", "x-served-by": "cache-akl10334-AKL" })).toEqual(["fastly", "github-pages"]);
    expect(ids(null, { "x-amz-cf-id": "x" })).toEqual(["cloudfront"]);
    expect(ids(null, { server: "AkamaiGHost" })).toEqual(["akamai"]);
    expect(ids(null, { "x-powered-by": "WP Engine" })).toEqual(["wp-engine"]);
  });
});

describe("DNS", () => {
  it("reads email, DNS hosts and aliases", () => {
    expect(ids(null, {}, { mx: ["1 SMTP.Google.com."] })).toEqual(["google-workspace"]);
    expect(ids(null, {}, { mx: ["0 kauri-org-nz.mail.protection.outlook.com."] })).toEqual(["microsoft-365"]);
    expect(ids(null, {}, { mx: ["10 mx.zoho.com.au."], ns: ["amy.ns.cloudflare.com."] })).toEqual(["cloudflare-dns", "zoho-mail"]);
    expect(ids(null, {}, { ns: ["ns-1375.awsdns-43.org.", "ns01.domaincontrol.com."] })).toEqual(["godaddy-dns", "route-53"]);
    expect(ids(null, {}, { cname: ["ext-cust.squarespace.com."] })).toEqual(["squarespace"]);
  });
  it("treats SPF as a hint only, and isn't fooled by lookalikes", () => {
    expect(get("google-workspace", null, {}, { txt: ["v=spf1 include:_spf.google.com ~all"] })?.confidence).toBe("hint");
    expect(ids(null, {}, { mx: ["10 notzoho.com.", "10 smtp.google.com.evil.nz."], ns: ["ns.cloudflare.com.evil.nz."] })).toEqual([]);
  });
  it("works with no page at all", () => expect(detectSoftware(null, NO_DNS)).toEqual({ found: [], thirdParties: [] }));
});

describe("other companies' addresses", () => {
  it("lists scripts and frames from other organisations only", () => {
    expect(look(`<script src="https://cdn.kauri.org.nz/a.js"></script><script src="//js.stripe.com/v3"></script><iframe src="https://www.youtube.com/embed/x"></iframe>
      <img src="https://images.example.com/a.png"><script src="/b.js"></script><script src="https://js.stripe.com/v4"></script><script src="https://rimu.org.nz/a.js"></script>`).thirdParties)
      .toEqual(["js.stripe.com", "www.youtube.com", "rimu.org.nz"]);
  });
});

describe("versions", () => {
  it("parses", () => {
    expect(parseVersion("v8.2.10")?.nums).toEqual([8, 2, 10]);
    expect(parseVersion("8.1.2-1ubuntu2.22")).toMatchObject({ nums: [8, 1, 2], distro: true });
    expect(parseVersion("8.2.7-1+deb12u1")?.distro).toBe(true);
    expect(parseVersion("7.3-alpha-66092")?.pre).toBe(true);
    expect(parseVersion("8.4.0RC1")?.pre).toBe(true);
    for (const junk of ["", "latest", "1.2.3.4.5", "20261221", "1..2", "1.2abc", "x1.2", "1".repeat(100)]) expect(parseVersion(junk), junk).toBeNull();
  });
  it("compares by number, not by letter", () => {
    expect(compareVersions("8.2.10", "8.2.9")).toBeGreaterThan(0);
    expect(compareVersions("6.8", "6.8.0")).toBe(0);
    expect(compareVersions("7.2-rc1", "7.2")).toBeLessThan(0);
    expect(compareVersions("1.0.2k", "1.0.2za")).toBeLessThan(0);
    expect(compareVersions("junk", "1.0")).toBeNull();
  });
});

describe("assess", () => {
  it("current, update and unsupported", () => {
    expect(judge("php", "8.2.37")).toMatchObject({ state: "current", supportEnds: "2026-12-31", latestInLine: "8.2.37", latest: "8.5.14" });
    expect(judge("php", "8.2.37").note).toContain("31 December 2026");
    expect(judge("php", "8.2.10").state).toBe("update");
    expect(judge("php", "8.1.34")).toMatchObject({ state: "unsupported", supportEnds: "2025-12-31" });
    expect(judge("jquery", "1.12.4")).toMatchObject({ state: "unsupported", supportEnds: null });
    expect(judge("jquery", "3.8.0").state).toBe("current");
    expect(judge("apache", "2.4.72").state).toBe("current");
  });
  it("support lasts until the end of its last day", () => {
    expect(assess(raw("php", "8.2.37"), feeds("2026-12-31T00:00:00Z"), new Date("2026-12-31T20:00:00Z")).state).toBe("current");
    expect(assess(raw("php", "8.2.37"), feeds("2026-12-31T00:00:00Z"), new Date("2027-01-01T01:00:00Z")).state).toBe("unsupported");
  });
  it("words WordPress's one-version rule carefully", () => {
    expect(judge("wordpress", "7.2").state).toBe("current");
    expect(judge("wordpress", "7.1").state).toBe("update");
    expect(judge("wordpress", "7.1.5")).toMatchObject({ state: "update", latest: "7.2" });
    expect(judge("wordpress", "7.1.5").note).toContain("only actively maintains its newest version");
    expect(judge("wordpress", "4.0.38").state).toBe("unsupported");
  });
  it("doesn't guess from a coarse version", () => {
    expect(judge("wordpress", "6").state).toBe("unknown");
    expect(judge("drupal", "11").state).toBe("unknown");
    expect(judge("jquery", "3").state).toBe("unknown");
    expect(judge("silverstripe", "5.4").state).toBe("unknown");
    expect(judge("silverstripe", "4.13").state).toBe("unsupported");
    expect(judge("drupal", "10").state).toBe("unsupported"); // every Drupal 10 line has ended
  });
  it("newer than our data, unmatched and junk are unknown", () => {
    for (const v of ["7.3-alpha-66092", "7.2.1", "8.0", "5.5.1", "banana"]) expect(judge("wordpress", v).state, v).toBe("unknown");
  });
  it("stale data never says current or update, but a past end date stands", () => {
    const old = feeds("2026-12-01T00:00:00Z");
    expect(judge("php", "8.2.37", {}, old).state).toBe("unknown");
    expect(judge("php", "8.2.10", {}, old)).toMatchObject({ state: "unknown", note: expect.stringContaining("14 days") });
    expect(judge("php", "8.1.34", {}, old).state).toBe("unsupported");
    expect(judge("php", "8.2.37", {}, feeds("not a date")).state).toBe("unknown");
  });
  it("copes with no data", () => {
    expect(judge("php", "7.4.3", {}, null)).toMatchObject({ state: "unknown", source: null });
    expect(judge("php", null, {}, null).state).toBe("hidden");
    expect(judge("constructor", "1.0").state).toBe("unknown");
  });
  it("doesn't call Linux distribution builds unsupported", () => {
    expect(judge("php", "8.1.2-1ubuntu2.22")).toMatchObject({ state: "unknown", note: expect.stringContaining("Linux distribution") });
    expect(judge("nginx", "1.18.0", { evidence: ["Server header: nginx/1.18.0 (Ubuntu)"] }).state).toBe("unknown");
    expect(judge("openssl", "1.0.2k-fips", { evidence: ["Server header: Apache/2.4.6 (CentOS) OpenSSL/1.0.2k-fips"] }).state).toBe("unknown");
    expect(judge("nginx", "1.18.0")).toMatchObject({ state: "unsupported", note: expect.stringContaining("add security fixes themselves") });
  });
  it("doesn't judge PHP when the server says it's a Linux distribution, which may add fixes itself", () => {
    const php = (server: string, v: string) => assess(get("php", null, { server, "x-powered-by": `PHP/${v}` })!, feeds(), NOW).state;
    expect(php("Apache/2.4.6 (CentOS)", "8.1.2")).toBe("unknown");
    expect(php("Apache/2.4.54 (Debian)", "8.1.2")).toBe("unknown");
    expect(php("nginx", "8.1.2")).toBe("unsupported");
  });
  it("never judges a version that only comes from ?ver=", () => {
    for (const v of ["1.12.4", "3.7.1"]) {
      const d = judge("jquery", v, { kind: "library", confidence: "likely", evidence: [`File: /js/jquery.min.js?ver=${v}`] });
      expect(d, v).toMatchObject({ state: "unknown", supportEnds: null, note: expect.stringContaining("can mean something else") });
    }
  });
  it("leaves WordPress's own jQuery to WordPress", () => {
    const bundled = (v: string) => judge("jquery", v, { kind: "library", evidence: [`File: /wp-includes/js/jquery/jquery.min.js?ver=${v}`] });
    expect(bundled("3.7.1").state).toBe("bundled");
    expect(bundled("1.12.4-wp")).toMatchObject({ state: "bundled", note: expect.stringContaining("comes with WordPress"), evidence: [expect.stringContaining("/wp-includes/")] });
  });
  it("managed products have nothing to judge", () => expect(judge("squarespace", null, { managed: true }).state).toBe("managed"));
});

describe("softwareFinding", () => {
  const item = (state: Detected["state"], over: Partial<Detected> = {}): Detected =>
    ({ ...raw("x", "1.0"), name: "Thing", latestInLine: null, latest: null, supportEnds: null, note: "", source: null, state, managed: state === "managed", ...over });
  const squarespace = item("managed", { name: "Squarespace", kind: "builder" });
  it("fixes come first", () => {
    expect(softwareFinding([item("update"), item("unsupported"), item("current")], true)).toMatchObject({ id: "software", status: "fix", priority: "medium", advice: "software-unsupported" });
    expect(softwareFinding([item("update"), item("hidden")], false)).toMatchObject({ status: "fix", priority: "medium", advice: "software-update" });
  });
  it("passes only when everything visible is current", () => {
    expect(softwareFinding([item("current"), squarespace], true).status).toBe("pass");
    for (const s of ["hidden", "unknown"] as const) expect(softwareFinding([item("current"), item(s)], true).status).toBe("unconfirmed");
    expect(softwareFinding([item("current")], false).status).toBe("unconfirmed");
  });
  it("says hidden versions are normal", () => expect(softwareFinding([item("hidden")], true).summary).toContain("normal and not a fault"));
  it("passes a hosted platform only when the page was read and the platform is clear", () => {
    expect(softwareFinding([squarespace], true)).toMatchObject({ status: "pass", summary: expect.stringContaining("Squarespace, which normally looks after the software updates") });
    expect(softwareFinding([squarespace], false).status).toBe("unconfirmed");
    expect(softwareFinding([{ ...squarespace, confidence: "hint" }], true).status).toBe("unconfirmed");
    expect(softwareFinding([item("managed", { name: "Cloudflare", kind: "cdn" })], true).status).toBe("unconfirmed");
  });
  it("finding nothing isn't a pass", () => expect(softwareFinding([], true).status).toBe("unconfirmed"));
  it("never claims a site is secure or safe, and avoids long dashes", () => {
    const all = [[], [squarespace], [item("current")], [item("hidden")], [item("unknown")], [item("update")], [item("unsupported")]].map((i) => softwareFinding(i, true).summary);
    const notes = ["8.2.37", "8.2.10", "8.1.34", "8.1.2-1ubuntu2.22", "9.9", null].map((v) => judge("php", v).note);
    for (const s of [...all, ...notes]) expect(s).not.toMatch(/is secure|is safe|vulnerab|[\u2013\u2014]/i);
  });
});
