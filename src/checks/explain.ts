import type { CheckId } from "./types.ts";

export interface Explanation { what: string; pass: string; limits: string; analogy: string }

/** Written in advance, like the advice. The analogies fit the building on the results page. */
export const EXPLAIN: Record<CheckId, Explanation> = {
  spf: {
    what: "A public list of the services allowed to send email using your domain. Other mail systems can look at it when a message claims to be from you.",
    pass: "Your list exists, can be read, and asks others to be suspicious of senders who aren't on it.",
    limits: "We can't tell whether the list is complete or whether every sender on it is still yours. On its own, SPF doesn't protect the \"from\" name people see. DMARC does that part.",
    analogy: "A note at the mailroom naming the couriers who carry your letters.",
  },
  dmarc: {
    what: "Your instruction to other mail systems about email that pretends to come from your address: let it through, treat it as suspicious, or refuse it.",
    pass: "You've asked mail systems to act on email that fakes your exact address. Many mail systems follow that request, but each one decides for itself.",
    limits: "It can't stop lookalike addresses, such as one with a letter swapped. We also can't see whether your own email passes. Your DMARC reports show that.",
    analogy: "Telling the post office what to do with letters that forge your letterhead.",
  },
  dkim: {
    what: "A digital signature added to email you send, so other mail systems can check it's yours and hasn't been changed. We look for the public half of the key.",
    pass: "We found at least one usable key, so at least one service can sign your email.",
    limits: "Keys can have any name and we only try common ones, so not finding one doesn't mean it's missing. We also can't see whether each service you use really signs your email.",
    analogy: "A wax seal on the envelope. If it's broken or missing, the reader knows to look twice.",
  },
  mx: {
    what: "The public setting that says which mail servers accept email for your domain.",
    pass: "Your domain lists a mail server that can be found, or clearly says it doesn't take email.",
    limits: "We don't connect to the mail server or send anything, so we can't tell whether your mailboxes work.",
    analogy: "The address on your letterbox. If it's wrong, letters go nowhere.",
  },
  mtasts: {
    what: "A setting that asks other mail systems to deliver email to you only over a private connection. It's an extra for organisations that already have the basics.",
    pass: "Your domain has one readable record saying these rules exist.",
    limits: "The rules themselves are in a file on the web that we don't open. We can't tell whether it's there, correct or switched on.",
    analogy: "A sign on your letterbox saying \"sealed envelopes only\".",
  },
  tlsrpt: {
    what: "A setting that tells other mail systems where to send a report if they couldn't deliver to you over a private connection.",
    pass: "Your domain gives a readable address for those reports.",
    limits: "We can't tell whether reports arrive or whether anyone reads them. It only reports problems and doesn't fix them.",
    analogy: "A phone number on the letterbox, so the postie can tell you when the flap is stuck.",
  },
  https: {
    what: "Whether your website answers over a secure connection. That stops others on the same network reading or changing what passes between your visitors and your site.",
    pass: "Your homepage opened over a secure connection when we visited.",
    limits: "It says nothing about how the site is run or whether it's honest. We also can't see when your certificate runs out.",
    analogy: "A solid front door, so people outside can't listen in or meddle with what's handed over.",
  },
  redirect: {
    what: "Whether people who use your old http:// address are sent to the secure https:// one.",
    pass: "Our visit to the http address ended up at a secure one.",
    limits: "We only try your homepage. Other pages or old links could behave differently.",
    analogy: "A sign on the old side door sending everyone round to the front door.",
  },
  hsts: {
    what: "A message from your site telling browsers to use only the secure address from now on, even if someone types the old one.",
    pass: "Your homepage sends that message, and browsers are asked to remember it for at least six months.",
    limits: "It normally helps only after someone's first visit. We don't check your subdomains.",
    analogy: "Regular visitors remembering to use the front door without being told.",
  },
  framing: {
    what: "Whether other websites can show your site inside theirs. A hidden copy can be used to trick people into clicking things.",
    pass: "Your homepage tells browsers which other sites, if any, may show it inside theirs.",
    limits: "We only look at the homepage. It doesn't stop someone making a separate copy of your site.",
    analogy: "Stopping someone building a fake counter over the top of your real one.",
  },
  nosniff: {
    what: "Whether browsers are told to trust the file type your site gives, rather than guessing.",
    pass: "Your homepage tells browsers not to guess.",
    limits: "It's one small safeguard. It doesn't check whether any file on your site is safe.",
    analogy: "Asking staff to go by the label on the box, not to guess what's inside.",
  },
  csp: {
    what: "A list, sent with your page, of the places it may load scripts and other parts from. It can limit the damage if bad code gets onto a page.",
    pass: "Your homepage sends a list like this.",
    limits: "We don't judge how strict the list is. A loose one gives little protection.",
    analogy: "A list at the front door of which suppliers may bring things in.",
  },
  cookies: {
    what: "Cookies are small notes a site asks your browser to keep, for example to remember that you're signed in. We check the safety settings on any your homepage sets.",
    pass: "Your homepage set no cookies when we visited, or the ones it set are kept to secure connections.",
    limits: "We see only cookies the homepage sends straight away. Ones added later, by scripts or after signing in, aren't covered. We guess which are for signing in from their names.",
    analogy: "A visitor's pass from the front counter. You don't want it left where anyone can copy it.",
  },
  mixed: {
    what: "Whether a secure page still asks for some of its parts, such as scripts, forms or pictures, over a connection that isn't secure.",
    pass: "We read your homepage's code and found nothing asked for that way.",
    limits: "We read only the homepage's own code. Parts added later by scripts or style files aren't covered, and nor are your other pages.",
    analogy: "A good front door doesn't help much if deliveries come through an open window.",
  },
  software: {
    what: "Whether your homepage shows the name and version of the software behind it, and whether that version still gets updates from its makers.",
    pass: "Nothing we could see on your homepage looked out of date.",
    limits: "Most sites don't show their versions, so out-of-date software can be there without us seeing it. An old version isn't proof of a problem either, because some hosts fix old versions themselves.",
    analogy: "The foundations of the building. We can see only the part above ground, so someone still needs to look underneath now and then.",
  },
  dnssec: {
    what: "A way for other systems to check that directions to your domain haven't been changed along the way.",
    pass: "Directions to your domain are signed, and the signature checked out when we looked.",
    limits: "It doesn't protect the website or email itself, or the account where you manage your domain. Use a strong password and two-step sign-in for that account.",
    analogy: "A tamper-proof seal on the signpost, so nobody can quietly turn it to point somewhere else.",
  },
  caa: {
    what: "A note on your domain naming the companies allowed to issue its security certificates. A certificate helps browsers know they've reached the real site.",
    pass: "Your domain names who may issue certificates for it.",
    limits: "We can't tell whether the companies listed are the right ones for your site. It also doesn't cancel certificates that already exist.",
    analogy: "A note on the signpost saying which locksmiths may cut keys for your building.",
  },
};
