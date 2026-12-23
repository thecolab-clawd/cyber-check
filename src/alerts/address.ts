/** Anyone can have a mailbox at these, so one there says nothing about who runs the domain. */
const SHARED_MAIL = new Set(`gmail.com googlemail.com outlook.com outlook.co.nz hotmail.com hotmail.co.nz hotmail.co.uk live.com live.co.nz msn.com yahoo.com yahoo.co.nz yahoo.co.uk ymail.com
rocketmail.com aol.com icloud.com me.com mac.com proton.me protonmail.com pm.me tutanota.com tuta.com tuta.io tutamail.com fastmail.com fastmail.fm hey.com zoho.com zohomail.com gmx.com gmx.net gmx.de
mail.com email.com mail.ru yandex.com yandex.ru qq.com 163.com 126.com naver.com web.de duck.com mozmail.com simplelogin.com anonaddy.me passmail.net hushmail.com inbox.com mailbox.org posteo.de runbox.com
xtra.co.nz spark.co.nz slingshot.co.nz orcon.net.nz orcon.co.nz vodafone.co.nz one.nz 2degrees.nz ihug.co.nz clear.net.nz paradise.net.nz snap.net.nz inspire.net.nz actrix.co.nz kinect.co.nz maxnet.co.nz
callplus.net.nz woosh.co.nz wave.co.nz es.co.nz netaccess.co.nz primowireless.co.nz contact.net.nz nowmail.co.nz skinny.co.nz bigpond.com bigpond.net.au optusnet.com.au btinternet.com comcast.net att.net verizon.net
mailinator.com guerrillamail.com 10minutemail.com temp-mail.org tempmail.com yopmail.com sharklasers.com trashmail.com getnada.com maildrop.cc dispostable.com throwawaymail.com moakt.com emailondeck.com`.split(/\s+/));
export const sharedMail = (domain: string): boolean => SHARED_MAIL.has(domain);

/** Ordinary addresses only. Returns it in lower case, or null. */
export function parseEmail(raw: unknown): { email: string; domain: string } | null {
  if (typeof raw !== "string" || raw.length > 254) return null;
  const m = /^([a-z0-9](?:[a-z0-9._%+'-]{0,62}[a-z0-9_-])?)@((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,60}[a-z0-9])$/.exec(raw.trim().toLowerCase());
  return m && !m[1]!.includes("..") ? { email: m[0], domain: m[2]! } : null;
}

/** jo+1@ and jo+2@ land in one mailbox, so they share one limit. Gmail ignores dots as well. */
export function mailboxOf(email: string): string {
  const [name = "", domain = ""] = email.split("@"), plain = name.split("+")[0]!;
  return /^(gmail|googlemail)\.com$/.test(domain) ? `${plain.replace(/\./g, "")}@gmail.com` : `${plain}@${domain}`;
}
