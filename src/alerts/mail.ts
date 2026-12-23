import type { Change } from "./watch.ts";

export interface Message { to: string; from: { name: string; email: string }; subject: string; text: string; html: string; headers?: Record<string, string> }
export interface Mailer { send(m: Message): Promise<unknown> }
export type Words = Pick<Message, "subject" | "text" | "html" | "headers">;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export interface Links { manage: string; /** Where the stop link goes. */ page: string; /** For the unsubscribe button built into email apps. */ oneClick: string }
type Part = string | { link: string; label: string } | { list: string[] } | { code: string };

/** Every email is built here from plain parts, so nothing can slip in as HTML. No pictures and no tracking. */
function build(subject: string, parts: Part[], links: Links | null, why: string, block = ""): Words {
  const foot = `The Colab, New Zealand. Contact us: https://thecolab.ai/contact`;
  const all: Part[] = [...parts];
  const text = all.map((p) => (typeof p === "string" ? p : "link" in p ? `${p.label}:\n${p.link}` : "code" in p ? p.code : p.list.map((l) => `- ${l}`).join("\n"))).join("\n\n");
  const html = all.map((p) => typeof p === "string" ? `<p style="margin:0 0 16px">${esc(p)}</p>`
    : "link" in p ? `<p style="margin:0 0 20px"><a href="${esc(p.link)}" style="display:inline-block;background:#036DA0;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:999px">${esc(p.label)}</a></p>`
    : "code" in p ? `<p style="margin:0 0 16px;font-family:monospace;background:#F4F1EA;padding:12px;border-radius:8px;word-break:break-all">${esc(p.code)}</p>`
    : `<ul style="margin:0 0 16px;padding-left:20px">${p.list.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`).join("");
  return {
    subject,
    text: `${text}\n\n--\n${why}${links ? `\nSee your alerts:\n${links.manage}\nStop these emails and delete your details:\n${links.page}` : ""}${block ? `\nNever want these emails? Block this address:\n${block}` : ""}\n${foot}\n`,
    html: `<!doctype html><html lang="en-NZ"><body style="margin:0;padding:24px;background:#F4F1EA;color:#263341;font:16px/1.55 Inter,Arial,sans-serif"><div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;padding:28px">${html}</div><p style="max-width:560px;margin:16px auto 0;font-size:13px;color:#5A6776">${esc(why)}${links ? ` <a href="${esc(links.manage)}" style="color:#036DA0">See your alerts</a>, or <a href="${esc(links.page)}" style="color:#036DA0">stop these emails and delete your details</a>.` : ""}${block ? ` <a href="${esc(block)}" style="color:#036DA0">Never want these emails? Block this address</a>.` : ""}<br>${esc(foot)}</p></body></html>`,
    ...(links ? { headers: { "List-Unsubscribe": `<${links.oneClick}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}),
  };
}

const WHY = "You're getting this because you signed up for alerts from the free cyber check.";


/** Goes to an address nobody has confirmed yet, so it repeats nothing that was typed into the form. */
export const confirmMail = (link: string, block: string): Words => build("Confirm your cyber check alerts", [
  "Someone, hopefully you, asked for free cyber check alerts to be sent to this address.",
  { link, label: "Confirm it was me" },
  "The link works once, and for 24 hours.",
  "If it wasn't you, do nothing. We'll delete the request within a day or so.",
], null, "This was sent because someone typed your address into the free cyber check.", block);

export const dnsMail = (domain: string, name: string, value: string, links: Links): Words => build("One more step for your alerts", [
  `Your email is confirmed. Next, show us that you look after ${domain}. Ask whoever runs your domain settings to add this TXT record:`,
  { code: `Name: ${name}` }, { code: `Value: ${value}` },
  "We look for it every hour or so and email you when it's found. If it isn't there in 7 days, we delete the request.",
  { link: links.manage, label: "Check it now" },
], links, WHY);

export const onMail = (domain: string, byDns: boolean, links: Links): Words => build("Your cyber check alerts are on", [
  `We'll look at the public settings for ${domain} about once a week, and email you only if something new needs a look.`,
  ...(byDns ? ["Leave the TXT record where it is. It's how we know you still look after the domain."] : []),
  "These checks can miss things, so no email doesn't mean everything is fine.",
  { link: links.manage, label: "See or stop your alerts" },
], links, WHY);

export const alreadyMail = (links: Links): Words => build("You already have cyber check alerts", [
  "Someone, hopefully you, asked for cyber check alerts you already have. Nothing has changed.",
  { link: links.manage, label: "See or stop your alerts" },
], links, WHY);

const AREA: Record<Change["area"], (n: number) => string> = {
  email: (n) => `Email: ${n === 1 ? "1 setting needs" : `${n} settings need`} a look`,
  website: (n) => `Website: ${n === 1 ? "1 setting needs" : `${n} settings need`} a look`,
  domain: (n) => `Domain: ${n === 1 ? "1 setting needs" : `${n} settings need`} a look`,
  software: () => "Software: something looks out of date",
  notice: (n) => `Notices: ${n === 1 ? "a new security notice" : `${n} new security notices`} about software your site seems to use`,
};
/** Says where to look, not what is wrong, because email can be forwarded or read by others. */
export function alertMail(domain: string, changes: Change[], fresh: string, links: Links): Words {
  const areas = (Object.keys(AREA) as Change["area"][]).map((a) => [a, changes.filter((c) => c.area === a).length] as const).filter(([, n]) => n > 0);
  return build("Your cyber check found something new", [
    `There's something new to look at for ${domain}. We checked twice before emailing you.`,
    { list: areas.map(([a, n]) => AREA[a](n)) },
    `${changes.some((c) => c.area !== "notice" && c.area !== "software") ? "It may be something you changed on purpose. " : ""}Run a fresh check to see the details and what to do.`,
    { link: fresh, label: "Run a fresh check" },
  ], links, WHY);
}

export const renewMail = (domain: string, days: number, renew: string, links: Links): Words => build("Still want your cyber check alerts?", [
  `We ask every six months. Do you still look after ${domain}, and still want alerts for it?`,
  { link: renew, label: "Choose whether to keep them" },
  `If we don't hear from you in ${days} days, we'll stop and delete your details.`,
], links, WHY);

export const endMail = (domain: string, reason: "renew" | "dns" | "optout", origin: string): Words => build("Your cyber check alerts have stopped", [
  `We've stopped checking ${domain} and deleted your details. ${{
    renew: "We asked if you still wanted alerts and didn't hear back.",
    dns: "The TXT record that shows you look after it has gone.",
    optout: "Its owner has asked us not to check it.",
  }[reason]}`,
  ...(reason === "optout" ? [] : [{ link: origin, label: "Sign up again" }]),
], null, "This is the last email about these alerts.");
