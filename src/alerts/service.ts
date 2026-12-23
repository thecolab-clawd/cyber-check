import { optedOut, RULES_VERSION, type Mode } from "../config.ts";
import { runChecks } from "../checks/run.ts";
import { loadFeeds } from "../feeds/store.ts";
import { Client, type FetchLike } from "../net/client.ts";
import { parseInput } from "../net/hostname.ts";
import { mailboxOf, parseEmail, sharedMail } from "./address.ts";
import * as mail from "./mail.ts";
import { hashToken, openVault, randomToken, type Vault } from "./secrets.ts";
import { ALERTS, CONSENT_VERSION, type Ready } from "./settings.ts";
import { firstLook, lookAgain, type Watch } from "./watch.ts";

/** What we keep about one sign-up. Always encrypted. */
interface Record_ {
  email: string; host: string; domain: string;
  consentAt: number; consentVersion: string;
  proof: "mailbox" | "dns" | null;
  watch: Watch | null; lastLook: number | null;
  renewBy: number | null; renewAsked: boolean;
  /** Times in a row the TXT record was missing, and that an email couldn't be sent. */
  missing: number; unsent: number;
}
interface Row { id: string; mailbox: string; status: "email" | "dns" | "active"; sealed: string; expires_at: number | null; next_at: number | null }

export interface Context { on: Ready; mode: Mode; fetcher: FetchLike; feeds: KVNamespace | undefined; now: () => number; /** Set up, but switched off. */ paused?: boolean }
export type Answer = { status: number; body: Record<string, unknown> };
const ok = (body: Record<string, unknown> = {}): Answer => ({ status: 200, body: { ok: true, ...body } });
const no = (status: number, error: string): Answer => ({ status, body: { error } });
const GONE = no(404, "This link has already been used, has run out, or the alerts were deleted. You can sign up again.");

const vaults = new Map<string, Promise<Vault>>();
const vaultFor = (secret: string) => {
  let v = vaults.get(secret);
  if (!v) vaults.set(secret, (v = openVault(secret)));
  return v;
};

export class Alerts {
  private readonly db: D1Database;
  private readonly c: Context;
  private readonly v: Vault;
  private constructor(c: Context, v: Vault) { this.c = c; this.db = c.on.db; this.v = v; }
  static async open(c: Context): Promise<Alerts> { return new Alerts(c, await vaultFor(c.on.secret)); }

  // ---------- links and email ----------
  /** After the # so the secret part never reaches a server log or another website. */
  private page = (what: string, token: string) => `${this.c.on.origin}/alerts#${what}=${token}`;
  private async links(id: string): Promise<mail.Links> {
    const [manage, stop] = await Promise.all([this.v.link("manage", id), this.v.link("stop", id)]);
    return { manage: this.page("manage", manage), page: this.page("stop", stop), oneClick: `${this.c.on.origin}/api/alerts/stop?t=${stop}` };
  }
  private send = (to: string, words: mail.Words) => this.c.on.mailer.send({ to, from: { name: "The Colab cyber check", email: this.c.on.from }, ...words });
  private record = async (id: string, domain: string) => ({ name: `_colab-check.${domain}`, value: `colab-check=${(await this.v.fingerprint("dns", id)).slice(0, 32)}` });

  /** Takes one from today's allowance. False when it's used up. */
  private async allow(key: string, max: number): Promise<boolean> {
    const day = new Date(this.c.now()).toISOString().slice(0, 10);
    const row = await this.db.prepare("INSERT INTO sends (day, key, n) VALUES (?1, ?2, 1) ON CONFLICT (day, key) DO UPDATE SET n = n + 1 WHERE n < ?3 RETURNING n").bind(day, key, max).first();
    return row !== null;
  }
  private get = (id: string) => this.db.prepare("SELECT * FROM alerts WHERE id = ?1").bind(id).first<Row>();
  /** False when it has changed since we read it, such as someone just renewing. */
  private removeSame = async (row: Row) => (await this.db.prepare("DELETE FROM alerts WHERE id = ?1 AND sealed = ?2 RETURNING id").bind(row.id, row.sealed).first()) !== null;
  private remove = (id: string) => this.db.prepare("DELETE FROM alerts WHERE id = ?1").bind(id).run();
  /**
   * Saves only if nobody else has changed or deleted it since we read it. Every sealed copy is different, so it
   * works as its own version number. False means stop: what we know is out of date, so send nothing.
   */
  private async save(row: Row, r: Record_, set: { status: Row["status"]; expires: number | null; next: number | null }): Promise<boolean> {
    const sealed = await this.v.seal(row.id, r);
    const done = await this.db.prepare("UPDATE alerts SET sealed = ?2, status = ?3, expires_at = ?4, next_at = ?5 WHERE id = ?1 AND sealed = ?6 RETURNING id")
      .bind(row.id, sealed, set.status, set.expires, set.next, row.sealed).first();
    if (!done) return false;
    Object.assign(row, { sealed, status: set.status, expires_at: set.expires, next_at: set.next });
    return true;
  }

  // ---------- signing up ----------
  /** Checks what was typed. The work itself is separate, so the reply is the same, and as fast, whoever has signed up. */
  signup(body: Record<string, unknown>, caller: string): { answer: Answer; work: (() => Promise<void>) | null } {
    const stop = (status: number, error: string) => ({ answer: no(status, error), work: null });
    const target = parseInput(body.address), who = parseEmail(body.email);
    if (!target.ok) return stop(400, target.reason);
    if (!who) return stop(400, "That doesn't look like an email address. Check the spelling.");
    if (body.consent !== true || body.version !== CONSENT_VERSION) return stop(400, "Tick the box to say you want these emails.");
    if (target.shared) return stop(400, "That address belongs to a shared service, so there's no way to show it's yours. Use your own domain.");
    if (optedOut(target.host)) return stop(403, "The owner of this address has asked us not to check it.");
    const dns = who.domain !== target.domain || sharedMail(who.domain);
    return { answer: ok({ dns }), work: () => this.request(who, target, caller) };
  }

  private async request(who: { email: string; domain: string }, target: { host: string; domain: string }, caller: string): Promise<void> {
    const now = this.c.now(), box = await this.v.fingerprint("mailbox", mailboxOf(who.email));
    if (await this.db.prepare("SELECT 1 FROM stops WHERE mailbox = ?1").bind(box).first()) return;
    if (!(await this.allow(`c:${await this.v.fingerprint("caller", caller)}`, ALERTS.perCaller)) || !(await this.allow(`m:${box}`, ALERTS.perMailbox))) return;
    // Strangers share Gmail, so they mustn't use up each other's allowance.
    if (!sharedMail(who.domain) && !(await this.allow(`d:${await this.v.fingerprint("maildomain", who.domain)}`, ALERTS.perMailDomain))) return;
    if (!(await this.allow("all", ALERTS.perDay))) return;

    const key = await this.v.fingerprint("who", `${target.host}|${who.email}`);
    const old = await this.db.prepare("SELECT * FROM alerts WHERE who = ?1").bind(key).first<Row>();
    if (old && (old.status === "active" || (old.status === "dns" && old.expires_at! > now))) {
      const links = await this.links(old.id), r = await this.v.open<Record_>(old.id, old.sealed);
      const txt = await this.record(old.id, r.domain);
      await this.send(r.email, old.status === "active" ? mail.alreadyMail(links) : mail.dnsMail(r.host, txt.name, txt.value, links));
      return;
    }
    const id = randomToken(), token = randomToken();
    const r: Record_ = { email: who.email, host: target.host, domain: target.domain, consentAt: now, consentVersion: CONSENT_VERSION, proof: null, watch: null, lastLook: null, renewBy: null, renewAsked: false, missing: 0, unsent: 0 };
    // A new request replaces an unconfirmed one, so only the newest link works. It never touches one that's further along.
    const saved = await this.db.prepare(`INSERT INTO alerts (id, who, mailbox, status, confirm_hash, sealed, expires_at) VALUES (?1, ?2, ?3, 'email', ?4, ?5, ?6)
      ON CONFLICT (who) DO UPDATE SET id = excluded.id, status = 'email', confirm_hash = excluded.confirm_hash, sealed = excluded.sealed, expires_at = excluded.expires_at, next_at = NULL
      WHERE alerts.status = 'email' OR (alerts.status = 'dns' AND alerts.expires_at <= ?7) RETURNING id`)
      .bind(id, key, box, await hashToken(token), await this.v.seal(id, r), now + ALERTS.confirmMs, now).first();
    if (saved) await this.send(who.email, mail.confirmMail(this.page("confirm", token), this.page("block", await this.v.link("block", box))));
  }

  /** The emailed link. Works once. */
  async confirm(token: unknown): Promise<Answer> {
    if (typeof token !== "string" || !/^[\w-]{43}$/.test(token)) return GONE;
    const row = await this.db.prepare("UPDATE alerts SET confirm_hash = NULL WHERE confirm_hash = ?1 AND status = 'email' AND expires_at > ?2 RETURNING *").bind(await hashToken(token), this.c.now()).first<Row>();
    if (!row) return GONE;
    const r = await this.v.open<Record_>(row.id, row.sealed), at = r.email.split("@")[1]!;
    if (at === r.domain && !sharedMail(at)) return this.activate(row, r, "mailbox");
    const now = this.c.now(), txt = await this.record(row.id, r.domain), links = await this.links(row.id);
    if (!(await this.save(row, r, { status: "dns", expires: now + ALERTS.dnsMs, next: now + ALERTS.dnsEvery }))) return GONE;
    await this.send(r.email, mail.dnsMail(r.host, txt.name, txt.value, links)).catch(() => {}); // the page shows it as well
    return this.manage(await this.v.link("manage", row.id));
  }

  private async activate(row: Row, r: Record_, proof: "mailbox" | "dns"): Promise<Answer> {
    const now = this.c.now(), id = row.id;
    Object.assign(r, { proof, renewBy: now + ALERTS.renewAfter, missing: 0 });
    // If another tab or the hourly run got there first, it has sent the email.
    if (await this.save(row, r, { status: "active", expires: null, next: now })) await this.send(r.email, mail.onMail(r.host, proof === "dns", await this.links(id))).catch(() => {});
    return this.manage(await this.v.link("manage", id));
  }

  // ---------- looking after a sign-up ----------
  private async owned(token: unknown): Promise<{ row: Row; r: Record_ } | null> {
    const id = await this.v.read("manage", token), row = id ? await this.get(id) : null;
    if (!row || (row.expires_at !== null && row.expires_at <= this.c.now())) return null;
    return { row, r: await this.v.open<Record_>(row.id, row.sealed) };
  }
  async manage(token: unknown): Promise<Answer> {
    const o = await this.owned(token);
    if (!o || o.row.status === "email") return GONE;
    const { row, r } = o;
    return ok({
      token, state: row.status, host: r.host, domain: r.domain, email: r.email, consentAt: r.consentAt, proof: r.proof, lastLook: r.lastLook, renewBy: r.renewBy, askRenew: r.renewAsked, paused: this.c.paused === true,
      ...(row.status === "dns" ? { record: await this.record(row.id, r.domain), expires: row.expires_at } : {}),
    });
  }
  /** "missing" and "unsure" are different: a failed lookup never counts against anyone. */
  private async txt(id: string, domain: string): Promise<"found" | "missing" | "unsure"> {
    const { name, value } = await this.record(id, domain);
    const a = await new Client(this.c.mode, this.c.fetcher).dns(name, "TXT");
    return a.kind === "error" ? "unsure" : a.kind === "ok" && a.records.some((t) => t.trim() === value) ? "found" : "missing";
  }
  async verify(token: unknown): Promise<Answer> {
    const o = await this.owned(token);
    if (!o || o.row.status === "email") return GONE;
    if (o.row.status === "active") return this.manage(token);
    const found = await this.txt(o.row.id, o.r.domain);
    if (found === "found") return this.activate(o.row, o.r, "dns");
    return no(409, found === "missing" ? "We can't see the record yet. New records can take an hour or more to show up. We'll keep looking." : "We couldn't look it up just now. Try again in a few minutes.");
  }
  /**
   * Only the link in the newest "Still want these?" email works, and only once. The page people keep open
   * doesn't offer this, because an old link doesn't show that someone can still read the mailbox.
   */
  async renew(token: unknown): Promise<Answer> {
    const both = await this.v.read("renew", token), id = both?.slice(0, 43) ?? "", asked = parseInt(both?.slice(44) ?? "", 36);
    for (let i = 0; both && i < 3; i++) {
      const row = await this.get(id);
      if (!row || row.status !== "active") return GONE;
      const r = await this.v.open<Record_>(id, row.sealed);
      if (r.renewBy !== asked) return GONE;
      if (r.proof === "dns" && (await this.txt(id, r.domain)) !== "found") return no(409, "We can't see the TXT record for this domain any more. Put it back, then try again.");
      Object.assign(r, { renewBy: this.c.now() + ALERTS.renewAfter, renewAsked: false, missing: 0 });
      if (await this.save(row, r, { status: "active", expires: null, next: row.next_at })) return this.manage(await this.v.link("manage", id));
      // The hourly run changed it while we looked. Start again from what it saved.
    }
    return both ? no(409, "That didn't save. Try again.") : GONE;
  }
  /** Says the same thing if it's already gone, so an old link never looks broken. */
  async stop(token: unknown): Promise<Answer> {
    const id = (await this.v.read("stop", token)) ?? (await this.v.read("manage", token));
    if (!id) return no(400, "That link isn't complete. Copy the whole link from the email.");
    await this.remove(id);
    return ok();
  }
  /** Stops everything for one mailbox and remembers its fingerprint, so nobody can sign it up again. */
  async block(token: unknown): Promise<Answer> {
    const box = await this.v.read("block", token);
    if (!box) return no(400, "That link isn't complete. Copy the whole link from the email.");
    await this.db.batch([
      this.db.prepare("INSERT INTO stops (mailbox) VALUES (?1) ON CONFLICT DO NOTHING").bind(box),
      this.db.prepare("DELETE FROM alerts WHERE mailbox = ?1").bind(box),
    ]);
    return ok();
  }

  // ---------- the hourly run ----------
  /** Runs even when alerts are off, so nothing is kept longer than we said. */
  async tidy(): Promise<void> {
    const now = this.c.now(), yesterday = new Date(now - 86400_000).toISOString().slice(0, 10);
    await this.db.batch([
      this.db.prepare("DELETE FROM alerts WHERE expires_at <= ?1").bind(now),
      this.db.prepare("DELETE FROM sends WHERE day < ?1").bind(yesterday),
      // Nobody has looked at these for two months, so alerts have been off all that time.
      this.db.prepare("DELETE FROM alerts WHERE status = 'active' AND next_at <= ?1").bind(now - ALERTS.paused),
    ]);
  }

  async run(): Promise<{ looked: number; told: number }> {
    const start = this.c.now();
    await this.tidy();
    // Counted separately, so a pile of unfinished sign-ups can't push out the real ones.
    const due = async (status: Row["status"], max: number) => (await this.db.prepare("SELECT * FROM alerts WHERE status = ?1 AND next_at <= ?2 ORDER BY next_at LIMIT ?3").bind(status, start, max).all<Row>()).results;
    const list = [...(await due("active", ALERTS.perRun)), ...(await due("dns", ALERTS.dnsPerRun))];
    const count = { looked: 0, told: 0 };
    for (const row of list) {
      if (this.c.now() - start > ALERTS.runMs) break;
      // Taking it moves it out of reach of another run. If this one dies, it comes round again in a few hours.
      const mine = await this.db.prepare("UPDATE alerts SET next_at = ?3 WHERE id = ?1 AND next_at = ?2 RETURNING *").bind(row.id, row.next_at, start + ALERTS.again).first<Row>();
      if (!mine) continue;
      count.looked++;
      try { if (await this.look(mine)) count.told++; } catch { /* One bad record mustn't stop the rest. */ }
    }
    return count;
  }

  private async end(row: Row, r: Record_, reason: "renew" | "dns" | "optout"): Promise<false> {
    if (await this.removeSame(row)) await this.send(r.email, mail.endMail(r.host, reason, this.c.on.origin)).catch(() => {});
    return false;
  }

  /** An email that didn't go. Tries again tomorrow, then gives up on an address that no longer works. */
  private async unsent(row: Row, r: Record_): Promise<false> {
    if (r.unsent >= ALERTS.unsent) await this.removeSame(row);
    else await this.save(row, r, { status: "active", expires: null, next: this.c.now() + ALERTS.retry });
    return false;
  }

  /** True when an alert was sent. */
  private async look(row: Row): Promise<boolean> {
    const now = this.c.now(), { id } = row, r = await this.v.open<Record_>(id, row.sealed);
    // Once we've asked about renewing, never sleep past the day we said we'd delete it.
    const later = (ms: number) => this.save(row, r, { status: "active", expires: null, next: r.renewAsked && r.renewBy !== null ? Math.min(now + ms, r.renewBy + ALERTS.renewGrace) : now + ms });
    if (optedOut(r.host)) return this.end(row, r, "optout");
    if (row.status === "dns") {
      if ((await this.txt(id, r.domain)) === "found") await this.activate(row, r, "dns");
      else await this.db.prepare("UPDATE alerts SET next_at = ?2 WHERE id = ?1").bind(id, now + ALERTS.dnsEvery).run();
      return false;
    }

    // First, so that a domain or mailbox that has stopped working can't keep a sign-up alive.
    if (r.renewBy !== null && r.renewAsked && now >= r.renewBy + ALERTS.renewGrace) return this.end(row, r, "renew");
    if (r.renewBy !== null && !r.renewAsked && now > r.renewBy) {
      if (r.unsent >= ALERTS.unsent) return this.unsent(row, r);
      // Counted before it's sent, so a crash can't have us asking for ever. The 30 days start when we ask.
      Object.assign(r, { renewBy: now, unsent: r.unsent + 1 });
      if (!(await later(ALERTS.again))) return false;
      const renew = this.page("renew", await this.v.link("renew", `${id}-${now.toString(36)}`));
      try {
        await this.send(r.email, mail.renewMail(r.host, ALERTS.renewGrace / 86400_000, renew, await this.links(id)));
      } catch {
        return this.unsent(row, r);
      }
      Object.assign(r, { renewAsked: true, unsent: 0 });
      if (!(await later(ALERTS.again))) return false;
    }
    if (r.proof === "dns") {
      const found = await this.txt(id, r.domain);
      if (found === "unsure") { await later(ALERTS.again); return false; }
      r.missing = found === "missing" ? r.missing + 1 : 0;
      if (r.missing >= 3) return this.end(row, r, "dns");
      if (r.missing) { await later(ALERTS.retry); return false; } // no proof, so no check
    }

    const feeds = await loadFeeds(this.c.feeds).catch(() => null);
    const report = await runChecks(new Client(this.c.mode, this.c.fetcher), r.host, r.domain, { mode: this.c.mode, feeds, now: new Date(now) }).catch(() => null);
    // Domains can vanish for a moment. We say nothing and look again tomorrow.
    if (!report || report.rulesVersion !== RULES_VERSION) { await later(ALERTS.retry); return false; }
    const day = (t: number) => new Date(t).toISOString().slice(0, 10), last = day(r.lastLook ?? now);
    r.lastLook = now;
    if (!r.watch) {
      r.watch = firstLook(report, day(now));
      await later(ALERTS.every);
      return false;
    }
    const before = r.watch, { watch, tell, nextIn } = lookAgain(before, report, now, last);
    r.watch = watch;
    // Saved before sending, so a crash can never send the same alert twice. Also stops here if it was just deleted.
    if (!(await later(nextIn)) || !tell.length) return false;
    try {
      await this.send(r.email, mail.alertMail(r.host, tell, `${this.c.on.origin}/#check=${r.host}`, await this.links(id)));
    } catch {
      Object.assign(r, { watch: before, unsent: r.unsent + 1 }); // it still needs telling
      return this.unsent(row, r);
    }
    if (r.unsent) { r.unsent = 0; await later(nextIn); }
    return true;
  }
}
