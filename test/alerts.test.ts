import { beforeEach, describe, expect, it } from "vitest";
import { mailboxOf, parseEmail, sharedMail } from "../src/alerts/address.ts";
import type { Message } from "../src/alerts/mail.ts";
import { openVault } from "../src/alerts/secrets.ts";
import { alertsReady, ALERTS, CONSENT_VERSION } from "../src/alerts/settings.ts";
import { firstLook, lookAgain } from "../src/alerts/watch.ts";
import type { Report } from "../src/checks/run.ts";
import { handle, runAlerts, type Env } from "../src/index.ts";
import { d1 } from "./d1.ts";
import { txt, world } from "./helpers.ts";

const HOUR = 3600_000, DAY = 24 * HOUR, SECRET = "s".repeat(40);
const allow = { limit: async () => ({ success: true }) } as RateLimit;
type Dns = Parameters<typeof world>[0];
const GOOD: Dns = { "trust.nz TXT": [txt("v=spf1 include:_spf.x.nz -all")], "_spf.x.nz TXT": [txt("v=spf1 ip4:93.184.216.34 -all")], "_dmarc.trust.nz TXT": [txt("v=DMARC1; p=reject")], "trust.nz MX": ["1 mx.trust.nz."], "mx.trust.nz A": ["93.184.216.34"] };
const BAD: Dns = { ...GOOD, "_dmarc.trust.nz TXT": [] };

function setup() {
  const { db, rows } = d1();
  let now = Date.parse("2026-12-23T00:00:00Z"), dns: Dns = { ...GOOD }, broken = false, ip = "203.0.113.200", before: (() => Promise<unknown>) | null = null;
  const sent: Message[] = [], asked: string[] = [];
  const env: Env = {
    MODE: "production", LIMIT_CLIENT: allow, LIMIT_TARGET: allow, ALERTS: "on", ALERTS_DB: db, ALERTS_SECRET: SECRET, ALERTS_FROM: "alerts@check.nz", ALERTS_ORIGIN: "https://check.nz",
    EMAIL: { send: async (m) => { if (broken) throw new Error("bounced"); sent.push(m); } },
  };
  const fetcher = async (u: string, i: RequestInit) => { asked.push(u); const f = before; before = null; if (f) await f(); return world(dns).fetcher(u, i); };
  const call = async (what: string, body: unknown, init: RequestInit = {}) => {
    const jobs: Promise<unknown>[] = [];
    const res = await handle(new Request(`https://other-host.nz/api/alerts/${what}`, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": ip }, body: JSON.stringify(body), ...init }), env, fetcher, (p) => jobs.push(p), () => now);
    await Promise.all(jobs);
    return { status: res.status, body: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() as any : null, headers: res.headers };
  };
  const t = {
    env, rows, sent, asked, call, now: () => now,
    later: (ms: number) => { now += ms; }, dns: (d: Dns) => { dns = d; }, breakMail: (on: boolean) => { broken = on; }, from: (a: string) => { ip = a; },
    /** Runs once, just before the next lookup: something happening part way through. */ during: (f: () => Promise<unknown>) => { before = f; },
    run: () => runAlerts(env, fetcher, () => now),
    signup: (email = "jo@trust.nz", address = "trust.nz", more = {}) => call("signup", { address, email, consent: true, version: CONSENT_VERSION, ...more }),
    link: (what: string, m = sent.at(-1)!) => new RegExp(`#${what}=([\\w.-]+)`).exec(m.text)?.[1] ?? "",
    async on(email?: string) { await t.signup(email); return (await call("confirm", { token: t.link("confirm") })).body; },
  };
  return t;
}
let t: ReturnType<typeof setup>;
beforeEach(() => { t = setup(); });

describe("alerts when switched off", () => {
  it.each(["ALERTS", "ALERTS_DB", "EMAIL", "ALERTS_SECRET", "ALERTS_FROM", "ALERTS_ORIGIN"] as const)("are off without %s", async (key) => {
    delete t.env[key];
    expect(alertsReady(t.env)).toBeNull();
    for (const what of ["signup", "confirm", "verify", ...(key === "ALERTS" ? [] : ["manage", "renew", "stop", "block"])]) expect((await t.call(what, {})).status).toBe(404);
    expect(await t.run()).toBeNull();
    expect(await (await handle(new Request("https://x.nz/api/config"), t.env)).json()).toMatchObject({ alerts: null });
    expect([t.sent, t.rows("SELECT * FROM alerts")]).toEqual([[], []]);
  });
  it("can be switched off later, and people can still stop", async () => {
    await t.on();
    const stop = t.link("stop"), before = t.sent.length;
    await t.signup("sam@trust.nz");
    t.env.ALERTS = "off";
    t.later(8 * DAY);
    expect(await t.run()).toBeNull();
    expect(t.asked.length).toBe(0); // nobody's site is looked at
    expect(t.sent.length).toBe(before + 1);
    expect(t.rows("SELECT status FROM alerts")).toEqual([{ status: "active" }]); // the unfinished one was still cleaned up
    expect((await t.call("stop", { token: stop })).status).toBe(200);
    expect(t.rows("SELECT * FROM alerts")).toEqual([]);
  });
  it("need the exact word, a long secret and an https address", () => {
    for (const bad of [{ ALERTS: "true" }, { ALERTS_SECRET: "short" }, { ALERTS_ORIGIN: "http://check.nz" }, { ALERTS_ORIGIN: "https://check.nz/x" }]) expect(alertsReady({ ...t.env, ...bad })).toBeNull();
  });
  it("a normal check saves nothing, even with alerts on", async () => {
    const res = await handle(new Request("https://x.nz/api/check", { method: "POST", headers: { "content-type": "application/json" }, body: '{"address":"trust.nz","permission":true}' }), t.env, world(GOOD).fetcher);
    await res.text();
    for (const table of ["alerts", "sends", "stops"]) expect(t.rows(`SELECT * FROM ${table}`)).toEqual([]);
  });
});

describe("signing up", () => {
  it("goes from form to confirmed email to weekly checks", async () => {
    expect((await t.signup()).body).toEqual({ ok: true, dns: false });
    expect(t.sent.length).toBe(1);
    expect(t.sent[0]).toMatchObject({ to: "jo@trust.nz", from: { email: "alerts@check.nz" } });
    // Someone could type anything into the form, so the first email repeats none of it.
    expect(t.sent[0]!.text + t.sent[0]!.html + t.sent[0]!.subject).not.toContain("trust.nz");
    expect(t.sent[0]!.text).toContain("https://check.nz/alerts#confirm=");
    expect(t.sent[0]!.text).not.toContain("other-host");
    expect(t.asked).toEqual([]); // nothing is looked at until it's confirmed
    const { body } = await t.call("confirm", { token: t.link("confirm") });
    expect(body).toMatchObject({ ok: true, state: "active", domain: "trust.nz", proof: "mailbox" });
    expect(t.sent[1]!.headers).toMatchObject({ "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
  });
  it("keeps nothing readable in the database", async () => {
    await t.on();
    await t.run();
    const all = JSON.stringify([...t.rows("SELECT * FROM alerts"), ...t.rows("SELECT * FROM sends")]);
    for (const word of ["trust", "jo@", "dmarc", t.link("manage")]) expect(all).not.toContain(word);
  });
  it("uses each link once", async () => {
    await t.signup();
    const token = t.link("confirm");
    const both = await Promise.all([t.call("confirm", { token }), t.call("confirm", { token })]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 404]);
    expect((await t.call("confirm", { token })).status).toBe(404);
  });
  it("forgets sign-ups nobody confirms", async () => {
    await t.signup();
    const token = t.link("confirm");
    t.later(ALERTS.confirmMs + 1);
    expect((await t.call("confirm", { token })).status).toBe(404);
    await t.run();
    expect(t.rows("SELECT * FROM alerts")).toEqual([]);
  });
  it("only honours the newest link", async () => {
    await t.signup();
    const old = t.link("confirm");
    await t.signup();
    expect((await t.call("confirm", { token: old })).status).toBe(404);
    expect((await t.call("confirm", { token: t.link("confirm") })).status).toBe(200);
    expect(t.rows("SELECT * FROM alerts").length).toBe(1);
  });
  it.each([
    ["no consent", { consent: false }], ["consent to older wording", { version: "2020-01-01" }], ["a bad email", { email: "jo@" }], ["two emails", { email: "jo@trust.nz,x@y.nz" }],
    ["a header trick", { email: "jo@trust.nz\r\nBcc: x@y.nz" }], ["a shared host", { address: "me.github.io" }], ["a private name", { address: "localhost" }],
  ])("refuses %s", async (_, more) => {
    expect((await t.signup(undefined, undefined, more)).status).toBe(400);
    expect([t.sent, t.rows("SELECT * FROM alerts")]).toEqual([[], []]);
  });
  it("answers the same whether or not someone has signed up", async () => {
    const first = await t.signup();
    await t.call("confirm", { token: t.link("confirm") });
    const again = await t.signup();
    expect(again.body).toEqual(first.body);
    expect(t.sent.at(-1)!.subject).toMatch(/already have/);
    for (let i = 0; i < 5; i++) expect((await t.signup()).body).toEqual(first.body);
  });
  it("can't be used to flood someone", async () => {
    for (const e of ["jo@trust.nz", "JO@trust.nz", "jo+1@trust.nz", "jo+2@trust.nz", "jo+3@trust.nz"]) await t.signup(e);
    for (const a of ["a.nz", "b.nz", "c.nz"]) await t.signup("jo@trust.nz", a);
    expect(t.sent.length).toBe(ALERTS.perMailbox);
    for (let i = 0; i < 60; i++) await t.signup(`p${i}@${i}.org.nz`);
    expect(t.sent.length).toBeLessThan(ALERTS.perCaller); // one computer
    t.sent.length = 0; t.later(DAY); t.from("203.0.113.201");
    for (let i = 0; i < 40; i++) { t.from(`203.0.113.${i}`); await t.signup(`q${i}@trust.nz`); }
    expect(t.sent.length).toBe(ALERTS.perMailDomain); // many computers, one organisation
    for (let i = 0; i < 40; i++) { t.from(`203.0.113.${i + 50}`); await t.signup(`q${i}@gmail.com`); }
    expect(t.sent.length).toBe(ALERTS.perMailDomain + 40); // strangers who share a mail company
    t.later(DAY);
    await t.signup();
    expect(t.sent.length).toBe(ALERTS.perMailDomain + 41);
  });
  it("lets someone block their address for good", async () => {
    await t.on();
    await t.signup("jo@trust.nz", "other.nz");
    const token = t.link("block");
    expect((await t.call("block", { token })).status).toBe(200);
    expect(t.rows("SELECT * FROM alerts")).toEqual([]);
    const n = t.sent.length;
    t.later(3 * DAY);
    await t.signup("jo+x@trust.nz");
    expect(t.sent.length).toBe(n);
  });
});

describe("showing the domain is yours", () => {
  it("isn't enough to have an email somewhere else", async () => {
    expect((await t.signup("me@gmail.com")).body.dns).toBe(true);
    const { body } = await t.call("confirm", { token: t.link("confirm") });
    expect(body).toMatchObject({ state: "dns", record: { name: "_colab-check.trust.nz" } });
    await t.run();
    expect(t.asked).toEqual([]); // no look at the site before there's proof
    t.later(HOUR);
    await t.run();
    expect(t.asked.length).toBe(1);
    expect((await t.call("verify", { token: body.token })).status).toBe(409);
    t.dns({ ...GOOD, "_colab-check.trust.nz TXT": [txt("something else"), txt(body.record.value)] });
    expect((await t.call("verify", { token: body.token })).body).toMatchObject({ state: "active", proof: "dns" });
  });
  it("a shared mail company's own domain needs the record too", async () => {
    expect((await t.signup("jo@xtra.co.nz", "xtra.co.nz")).body.dns).toBe(true);
    expect((await t.call("confirm", { token: t.link("confirm") })).body.state).toBe("dns");
    expect((await t.signup("jo@mail.other.nz", "other.nz")).body.dns).toBe(true); // a subdomain isn't the domain
  });
  it("finds the record by itself, and gives up after a week", async () => {
    await t.signup("me@gmail.com");
    const { body } = await t.call("confirm", { token: t.link("confirm") });
    t.later(2 * HOUR); t.dns({ "_colab-check.trust.nz TXT": [txt(body.record.value)] });
    await t.run();
    expect(t.sent.at(-1)!.subject).toMatch(/are on/);
    await t.signup("you@gmail.com");
    await t.call("confirm", { token: t.link("confirm") });
    t.dns({}); t.later(ALERTS.dnsMs + 1);
    await t.run();
    expect(t.rows("SELECT * FROM alerts").length).toBe(1);
  });
  it("one person's record doesn't work for another", async () => {
    await t.signup("a@gmail.com");
    const a = (await t.call("confirm", { token: t.link("confirm") })).body;
    await t.signup("b@gmail.com");
    const b = (await t.call("confirm", { token: t.link("confirm") })).body;
    expect(a.record.value).not.toBe(b.record.value);
    t.dns({ "_colab-check.trust.nz TXT": [txt(a.record.value)] });
    expect((await t.call("verify", { token: b.token })).status).toBe(409);
  });
  it("stops when the record goes, but not when a lookup fails", async () => {
    await t.signup("me@gmail.com");
    const { body } = await t.call("confirm", { token: t.link("confirm") });
    const proof = { "_colab-check.trust.nz TXT": [txt(body.record.value)] };
    t.dns({ ...GOOD, ...proof });
    await t.call("verify", { token: body.token });
    await t.run();
    t.dns({ ...GOOD, "_colab-check.trust.nz TXT": "servfail" }); t.later(8 * DAY);
    for (let i = 0; i < 6; i++) { await t.run(); t.later(DAY); }
    expect(t.rows("SELECT * FROM alerts").length).toBe(1);
    t.dns(GOOD);
    for (let i = 0; i < 3; i++) { await t.run(); t.later(DAY); }
    expect(t.rows("SELECT * FROM alerts")).toEqual([]);
    expect(t.sent.at(-1)!.text).toContain("TXT record that shows you look after it has gone");
  });
});

describe("telling people", () => {
  const week = async () => { t.later(7 * DAY); await t.run(); };
  beforeEach(async () => { await t.on(); await t.run(); t.sent.length = 0; });

  it("says nothing while nothing changes", async () => { for (let i = 0; i < 4; i++) await week(); expect(t.sent).toEqual([]); });
  it("looks twice, then sends one email without the details", async () => {
    t.dns(BAD);
    await week();
    expect(t.sent).toEqual([]);
    t.later(HOUR); await t.run();
    expect(t.sent).toEqual([]);
    t.later(6 * HOUR); await t.run();
    expect(t.sent.length).toBe(1);
    expect(t.sent[0]!.text).toContain("Email: 1 setting needs a look");
    expect(t.sent[0]!.text).toContain("https://check.nz/#check=trust.nz");
    expect(t.sent[0]!.text.replace(/https:\S+/g, "")).not.toMatch(/dmarc|spf|p=none/i);
    for (let i = 0; i < 5; i++) await week();
    expect(t.sent.length).toBe(1);
  });
  it("ignores a blip, a failed lookup and an improvement", async () => {
    t.dns(BAD); await week(); t.dns(GOOD); t.later(6 * HOUR); await t.run();
    t.dns({ ...GOOD, "_dmarc.trust.nz TXT": "servfail" }); await week(); t.later(6 * HOUR); await t.run();
    t.dns("nope" as unknown as Dns); await week();
    t.dns({ ...GOOD, "trust.nz SOA": "nxdomain" }); await week();
    t.dns(GOOD); await week();
    expect(t.sent).toEqual([]);
  });
  it("groups changes, and stays quiet about something that flaps", async () => {
    t.dns({ ...BAD, "trust.nz TXT": [] }); await week(); t.later(6 * HOUR); await t.run();
    expect(t.sent.length).toBe(1);
    expect(t.sent[0]!.text).toContain("Email: 2 settings need a look");
    t.dns(GOOD); await week(); t.dns(BAD); await week(); t.later(6 * HOUR); await t.run();
    expect(t.sent.length).toBe(1);
  });
  it("never sends the same alert twice when two runs overlap", async () => {
    t.dns(BAD); await week(); t.later(6 * HOUR);
    await Promise.all([t.run(), t.run(), t.run()]);
    expect(t.sent.length).toBe(1);
  });
  it("tries again when an email fails, then gives up on a dead address", async () => {
    t.dns(BAD); await week(); t.breakMail(true); t.later(6 * HOUR); await t.run();
    t.breakMail(false); t.later(DAY); await t.run();
    expect(t.sent.length).toBe(1);
    t.dns({ ...BAD, "trust.nz TXT": [] }); await week(); t.breakMail(true);
    for (let i = 0; i < 12; i++) { t.later(DAY); await t.run(); }
    expect(t.rows("SELECT * FROM alerts")).toEqual([]);
  });
  it("asks again after six months, and deletes when nobody answers", async () => {
    for (let i = 0; i < 26; i++) await week();
    expect(t.sent.map((m) => m.subject)).toEqual(["Still want your cyber check alerts?"]);
    const { body } = await t.call("renew", { token: t.link("renew") });
    expect(body.askRenew).toBe(false);
    for (let i = 0; i < 26; i++) await week();
    expect(t.sent.length).toBe(2);
    for (let i = 0; i < 6; i++) await week();
    expect(t.rows("SELECT * FROM alerts")).toEqual([]);
    expect(t.sent.at(-1)!.subject).toMatch(/stopped/);
  });
});

describe("awkward moments", () => {
  const week = async () => { t.later(7 * DAY); await t.run(); };
  const sixMonths = async () => { for (let i = 0; i < 25; i++) await week(); t.sent.length = 0; };
  it("deletes a sign-up whose mailbox has gone, even if we only ever ask about renewing", async () => {
    await t.on(); await t.run(); await sixMonths();
    t.breakMail(true); await week();
    for (let i = 0; i < 9; i++) { t.later(DAY); await t.run(); }
    expect(t.rows("SELECT * FROM alerts")).toEqual([]);
  });
  it("deletes a sign-up whose domain settings can't be read any more", async () => {
    await t.signup("me@gmail.com");
    const { body } = await t.call("confirm", { token: t.link("confirm") });
    t.dns({ ...GOOD, "_colab-check.trust.nz TXT": [txt(body.record.value)] });
    await t.call("verify", { token: body.token });
    t.dns({ ...GOOD, "_colab-check.trust.nz TXT": "servfail" });
    for (let i = 0; i < 32; i++) await week();
    expect(t.rows("SELECT * FROM alerts")).toEqual([]);
    expect(t.sent.at(-1)!.subject).toMatch(/stopped/);
  });
  it("keeps an answer given while a check is running", async () => {
    await t.on(); await t.run(); await sixMonths(); await week();
    const token = t.link("renew");
    t.later(7 * DAY); t.asked.length = 0;
    t.during(async () => expect((await t.call("renew", { token })).status).toBe(200));
    await t.run();
    expect(t.asked.length).toBeGreaterThan(0);
    t.sent.length = 0;
    for (let i = 0; i < 10; i++) await week();
    expect(t.sent).toEqual([]);
    expect(t.rows("SELECT * FROM alerts").length).toBe(1);
  });
  it("deletes on the day we said, not at the next weekly look", async () => {
    await t.on(); await t.run(); await sixMonths(); await week();
    t.later(ALERTS.renewGrace - HOUR); await t.run();
    expect(t.rows("SELECT * FROM alerts").length).toBe(1);
    t.later(HOUR); await t.run();
    expect(t.rows("SELECT * FROM alerts")).toEqual([]);
  });
  it("doesn't delete someone who renews at the last moment", async () => {
    await t.signup("me@gmail.com");
    const { body } = await t.call("confirm", { token: t.link("confirm") }), proof = { "_colab-check.trust.nz TXT": [txt(body.record.value)] };
    t.dns({ ...GOOD, ...proof });
    await t.call("verify", { token: body.token }); await t.run(); await sixMonths(); await week();
    const token = t.link("renew");
    t.dns(GOOD); t.later(7 * DAY); await t.run(); t.later(DAY); await t.run(); // missing twice
    t.later(DAY); t.sent.length = 0;
    // The third lookup says it's missing, but it comes back before we act on that.
    t.during(async () => { t.dns({ ...GOOD, ...proof }); expect((await t.call("renew", { token })).status).toBe(200); t.dns(GOOD); });
    await t.run();
    expect([t.rows("SELECT * FROM alerts").length, t.sent]).toEqual([1, []]);
  });
  it("turns on once when two tabs find the record together", async () => {
    await t.signup("me@gmail.com");
    const { body } = await t.call("confirm", { token: t.link("confirm") });
    t.dns({ ...GOOD, "_colab-check.trust.nz TXT": [txt(body.record.value)] });
    t.sent.length = 0; t.later(2 * HOUR);
    const both = await Promise.all([t.call("verify", { token: body.token }), t.call("verify", { token: body.token }), t.run()]);
    expect(both.slice(0, 2).map((r: any) => r.body.state)).toEqual(["active", "active"]);
    expect(t.sent.length).toBe(1);
  });
  it("renews only from the newest email, and only once", async () => {
    await t.on(); await t.run();
    const manage = t.link("manage");
    await sixMonths(); await week();
    const token = t.link("renew");
    expect((await t.call("renew", { token: manage })).status).toBe(404);
    expect((await t.call("renew", { token })).body).toMatchObject({ state: "active", askRenew: false });
    expect((await t.call("renew", { token })).status).toBe(404);
  });
  it("keeps two sites at one domain apart, and links to the right one", async () => {
    await t.on();
    await t.signup("jo@trust.nz", "shop.trust.nz");
    expect((await t.call("confirm", { token: t.link("confirm") })).body).toMatchObject({ host: "shop.trust.nz", domain: "trust.nz" });
    expect(t.rows("SELECT * FROM alerts").length).toBe(2);
    await t.run(); t.sent.length = 0; t.dns(BAD); await week(); t.later(6 * HOUR); await t.run();
    expect(t.sent.map((m) => /#check=(\S+)/.exec(m.text)![1]).sort()).toEqual(["shop.trust.nz", "trust.nz"]);
  });
  it("speaks up later if something it told them about breaks again and stays broken", async () => {
    await t.on(); await t.run(); t.sent.length = 0;
    t.dns(BAD); await week(); t.later(6 * HOUR); await t.run();
    expect(t.sent.length).toBe(1);
    t.dns(GOOD); await week(); t.dns(BAD); await week();
    expect(t.sent.length).toBe(1);
    for (let i = 0; i < 4; i++) { await week(); t.later(6 * HOUR); await t.run(); }
    expect(t.sent.length).toBe(2);
  });
  it("shows and stops alerts while they're switched off, then deletes the lot after two months", async () => {
    await t.on(); await t.run();
    const token = t.link("manage");
    t.env.ALERTS = "off";
    expect((await t.call("manage", { token })).body).toMatchObject({ paused: true, state: "active" });
    t.later(50 * DAY); await t.run();
    expect(t.rows("SELECT * FROM alerts").length).toBe(1);
    t.later(20 * DAY); await t.run();
    expect(t.rows("SELECT * FROM alerts")).toEqual([]);
  });
});

describe("stopping", () => {
  it("deletes everything in one click, with or without a page", async () => {
    await t.on();
    const url = /<(https:\/\/check\.nz\/api\/alerts\/)(stop\?t=[^>]+)>/.exec(t.sent.at(-1)!.headers!["List-Unsubscribe"]!)!;
    const get = await t.call(url[2]!, undefined, { method: "GET", body: null });
    expect([get.status, get.headers.get("location")]).toEqual([303, expect.stringMatching(/^https:\/\/check\.nz\/alerts#stop=/)]);
    expect(t.rows("SELECT * FROM alerts").length).toBe(1); // opening a link alone changes nothing
    const post = () => t.call(url[2]!, undefined, { body: "List-Unsubscribe=One-Click", headers: { "content-type": "application/x-www-form-urlencoded" } });
    expect((await post()).status).toBe(200);
    expect(t.rows("SELECT * FROM alerts")).toEqual([]);
    expect((await post()).status).toBe(200); // an old link still works
  });
  it("sends nothing more, even part way through a run", async () => {
    await t.on(); await t.run();
    const manage = t.link("manage");
    t.dns(BAD); t.later(7 * DAY); await t.run(); t.later(6 * HOUR); t.sent.length = 0;
    const running = t.run();
    await t.call("stop", { token: manage });
    await running;
    expect(t.sent).toEqual([]);
  });
  it("keeps each kind of link to its own job, and refuses made-up ones", async () => {
    await t.signup();
    const block = t.link("block");
    await t.call("confirm", { token: t.link("confirm") });
    const stop = t.link("stop"), manage = t.link("manage");
    expect((await t.call("manage", { token: stop })).status).toBe(404);
    expect((await t.call("block", { token: stop })).status).toBe(400);
    expect((await t.call("stop", { token: block })).status).toBe(400);
    for (const bad of [manage.slice(0, -2) + "xx", "", null, 5, {}, "a.b", `${manage}x`]) for (const what of ["manage", "stop", "renew", "verify", "block", "confirm"]) expect((await t.call(what, { token: bad })).status, what).toBeGreaterThanOrEqual(400);
    expect(t.rows("SELECT * FROM alerts").length).toBe(1);
  });
  it("needs JSON for everything except the email button", async () => {
    expect((await t.call("signup", undefined, { body: "address=trust.nz", headers: { "content-type": "application/x-www-form-urlencoded" } })).status).toBe(415);
    expect((await t.call("signup", undefined, { method: "GET", body: null })).status).toBe(405);
  });
});

describe("small parts", () => {
  it("reads emails strictly", () => {
    expect(parseEmail(" Jo.B+x@Trust.org.NZ ")).toEqual({ email: "jo.b+x@trust.org.nz", domain: "trust.org.nz" });
    for (const e of ["", "jo", "@x.nz", "a@b", "a..b@x.nz", "a@x.nz>", "\"a b\"@x.nz", "a@1.2.3.4", "a@x.nz\n", 5, null, "a".repeat(300) + "@x.nz"].filter((e) => e !== "a@x.nz\n")) expect(parseEmail(e), String(e)).toBeNull();
    expect(mailboxOf("j.o+a@gmail.com")).toBe(mailboxOf("jo@googlemail.com"));
    expect(sharedMail("gmail.com") && !sharedMail("trust.nz")).toBe(true);
  });
  it("can't open a record with another secret or another id", async () => {
    const a = await openVault(SECRET), b = await openVault("t".repeat(40)), sealed = await a.seal("one", { x: 1 });
    expect(await a.open("one", sealed)).toEqual({ x: 1 });
    await expect(a.open("two", sealed)).rejects.toThrow();
    await expect(b.open("one", sealed)).rejects.toThrow();
  });
  const report = (o: Partial<Report>): Report => ({ rulesVersion: "1", results: [], software: { items: [{ id: "wordpress", state: "hidden" }] }, news: { related: [], general: [], sources: [] }, ...o }) as unknown as Report;
  const note = (url: string, published: string, product = "wordpress", newerThanYours = false) => ({ url, published, product, newerThanYours });
  const news = (...related: unknown[]) => ({ news: { related, general: [], sources: [] } }) as unknown as Partial<Report>;
  it("tells about a new notice once, and never an old one", () => {
    const w = firstLook(report(news(note("https://a/1", "2026-12-01"))), "2026-12-23");
    const next = report(news(note("https://a/1", "2026-12-01"), note("https://a/0", "2026-11-01"), note("https://a/2", "2026-12-24")));
    const one = lookAgain(w, next, 1e12, "2026-12-23"), two = lookAgain(one.watch, next, 1e12, "2026-12-24"), three = lookAgain(two.watch, next, 1e12, "2026-12-24");
    expect([one.tell, two.tell.map((c) => c.key), three.tell]).toEqual([[], ["https://a/2"], []]);
  });
  it("skips notices for software that's current or looked after by the provider", () => {
    for (const state of ["current", "managed", "bundled"]) {
      const s = { software: { items: [{ id: "wordpress", state }] } } as unknown as Partial<Report>;
      expect(lookAgain(firstLook(report(s), "2026-12-23"), report({ ...s, ...news(note("https://a/2", "2026-12-24")) }), 1e12, "2026-12-23").watch.pending).toEqual([]);
    }
  });
  it("doesn't blame the site when our rules change", () => {
    const r = (rulesVersion: string, status: string) => report({ rulesVersion, results: [{ id: "spf", area: "email", status, priority: "high" }] } as unknown as Partial<Report>);
    expect(lookAgain(firstLook(r("1", "pass"), "2026-12-23"), r("2", "fix"), 1e12, "2026-12-23").watch.pending).toEqual([]);
    expect(lookAgain(firstLook(r("1", "pass"), "2026-12-23"), r("1", "fix"), 1e12, "2026-12-23").watch.pending).toEqual(["spf"]);
  });
  it("doesn't treat old notices as news when our rules learn a new product", () => {
    const old = firstLook(report({}), "2026-12-01"), r = report({ rulesVersion: "2", ...news(note("https://a/1", "2026-12-10"), note("https://a/2", "2026-12-30")) });
    const one = lookAgain(old, r, 1e12, "2026-12-20"), two = lookAgain(one.watch, r, 1e12, "2026-12-30");
    expect([one.watch.pending, two.tell.map((c) => c.key)]).toEqual([["https://a/2"], ["https://a/2"]]);
  });
});
