import type { AdviceId } from "./types.ts";

export interface Advice { why: string; steps: string[]; who: string; guide?: string }

/** Set to true only once a named person has read and approved every entry below. */
export const ADVICE_REVIEWED = false;

const DNS_PERSON = "Whoever looks after your domain or email";
const EMAIL_GUIDE = "https://www.ownyouronline.govt.nz/business/get-protected/guides/preventing-your-email-from-being-spoofed/";
const HTTPS_GUIDE = "https://www.ownyouronline.govt.nz/business/get-protected/guides/benefits-of-using-https-across-your-website";
const WEB_PERSON = "Whoever looks after your website, or your web host";

/** Written in advance. No text here is generated when a check runs. */
export const ADVICE: Record<AdviceId, Advice> = {
  "spf-add": {
    why: "Without this list, other mail systems have a harder time telling your real email from a fake sent in your name.",
    steps: [
      "List every service that sends email for you: your mailbox, newsletters, accounting software, website forms.",
      "Look up the SPF setting in each service's help pages.",
      "Add one TXT record to your domain that covers them all, and make this the very last part: ~all",
      "If you never send email from this domain, use this instead: v=spf1 -all",
    ],
    who: DNS_PERSON,
    guide: EMAIL_GUIDE,
  },
  "spf-merge": {
    why: "Only one SPF record is allowed. With more than one, mail systems treat them all as broken.",
    steps: ["Make one TXT record that starts with v=spf1 and lists every sender from all of them.", "Keep only one \"all\", as the very last part. Anything after it is ignored, which can stop your real email.", "Delete the extras.", "Send a test email from each service you use."],
    who: DNS_PERSON,
  },
  "spf-ending": {
    why: "The record doesn't tell mail systems to be suspicious of senders that aren't on your list.",
    steps: ["Check the list covers every service that sends email for you.", "Make the last part of the record: ~all", "Once your real email is arriving fine, consider: -all"],
    who: DNS_PERSON,
  },
  "spf-lookups": {
    why: "SPF allows at most 10 lookups. Past that, mail systems can treat the whole record as broken.",
    steps: ["Remove services you no longer use.", "Ask your email provider whether any entries can be combined or moved to a subdomain."],
    who: DNS_PERSON,
  },
  "spf-broken": {
    why: "That part leads to a list that is missing or has a mistake in it, so mail systems can treat your whole record as broken.",
    steps: ["Find the entry shown above.", "If you no longer use that service, remove it.", "If you do, compare it with the service's help pages. If it matches, tell the service its SPF record is broken."],
    who: DNS_PERSON,
  },
  "spf-syntax": {
    why: "One mistake can make mail systems ignore the whole list.",
    steps: ["Look at the part shown above. A stray space or a missing name is the usual cause.", "Compare it with the exact text in your email provider's help pages.", "Send a test email from each service you use."],
    who: DNS_PERSON,
  },
  "spf-after-all": {
    why: "Mail systems stop reading at \"all\", so senders listed after it may have their email treated as fake.",
    steps: ["Move every sender in front of the first \"all\".", "Keep that first \"all\" as the last part and delete any others.", "Send a test email from each service you use."],
    who: DNS_PERSON,
  },
  "spf-redirect": {
    why: "Your record hands over to another one, so that's where the ending has to be fixed. Adding \"all\" to yours would switch the other list off and could stop your real email.",
    steps: ["Don't add anything to your own record yet.", "Ask whoever runs the address after redirect= to make their record end with: ~all"],
    who: DNS_PERSON,
  },
  "dmarc-subdomains": {
    why: "Someone could still send fake email from a made-up address like accounts@pay.yourdomain.",
    steps: ["Check whether you send real email from any subdomains, and that it passes.", "Then remove the sp=none setting, so subdomains follow your main policy."],
    who: DNS_PERSON,
  },
  "dmarc-add": {
    why: "DMARC tells other mail systems what to do with email that pretends to be from you. Without it, they decide for themselves.",
    steps: [
      "Set up SPF and DKIM first.",
      "Add a TXT record named _dmarc, using your own address for reports: v=DMARC1; p=none; rua=mailto:reports@yourdomain.org.nz",
      "Read the reports for a few weeks and fix any of your own email that fails.",
      "Then change p=none to p=quarantine, and later p=reject.",
    ],
    who: DNS_PERSON,
    guide: EMAIL_GUIDE,
  },
  "dmarc-merge": {
    why: "Only one DMARC record is allowed. With more than one, mail systems ignore them.",
    steps: ["Keep the record you want and delete the others."],
    who: DNS_PERSON,
  },
  "dmarc-policy": {
    why: "The record is there but doesn't contain a policy mail systems will recognise.",
    steps: ["Make sure the record starts with v=DMARC1 in capitals, then has a policy: p=none, p=quarantine or p=reject.", "Start with p=none if you aren't sure all your real email passes."],
    who: DNS_PERSON,
  },
  "dmarc-enforce": {
    why: "Watching first is the right way to start, but on its own it doesn't ask mail systems to stop email that pretends to be from you.",
    steps: ["Check your DMARC reports to see that your real email passes.", "Fix anything of yours that fails.", "Change the policy to p=quarantine, and later p=reject."],
    who: DNS_PERSON,
    guide: EMAIL_GUIDE,
  },
  "dmarc-partial": {
    why: "Your policy is in testing or covers only part of your email, so some fakes are still let through.",
    steps: ["Check your reports show your real email passing.", "Remove the pct or t=y setting so the policy covers everything."],
    who: DNS_PERSON,
  },
  "dkim-weak": {
    why: "A short signing key can be broken, letting someone sign email as you.",
    steps: ["Ask your email provider to create a new 2048-bit DKIM key.", "Publish the new key, switch to it, then remove the old one."],
    who: DNS_PERSON,
  },
  "mx-broken": {
    why: "The mail servers listed for your domain couldn't be found, so email to you may bounce.",
    steps: ["Compare your MX records with your email provider's setup page.", "Correct or remove the entry shown above."],
    who: DNS_PERSON,
  },
  "https-downgrade": {
    why: "People who use the secure address are sent back to one that isn't secure.",
    steps: ["Check your website's main address is set to https://.", "Look for a redirect rule that points to http:// and correct it."],
    who: WEB_PERSON,
  },
  "redirect-add": {
    why: "People who type your address without https can land on a version others on the same network could read or change.",
    steps: ["Check the site works properly at https://.", "Turn on \"Force HTTPS\" or \"Always use HTTPS\" in your hosting settings."],
    who: WEB_PERSON,
    guide: HTTPS_GUIDE,
  },
  "hsts-add": {
    why: "This setting tells browsers to use only the secure version of your site on later visits.",
    steps: [
      "Make sure every page works over https://.",
      "Add this header and check nothing breaks for a few days: Strict-Transport-Security: max-age=300",
      "Browsers remember this setting, so raise it in stages. Aim for: max-age=31536000",
    ],
    who: WEB_PERSON,
  },
  "hsts-longer": {
    why: "The setting is on, but browsers forget it too quickly for it to help much.",
    steps: ["If the site has been fine over https://, raise max-age to 31536000 (one year)."],
    who: WEB_PERSON,
  },
  "framing-add": {
    why: "Another site could load yours invisibly and trick people into clicking things on it.",
    steps: ["If your site already sends a Content-Security-Policy, add this to it rather than sending a second one. If not, add this header: Content-Security-Policy: frame-ancestors 'self'", "If another site is meant to embed yours, such as a booking page, list it there too."],
    who: WEB_PERSON,
  },
  "nosniff-add": {
    why: "This stops browsers guessing file types, which can turn a harmless-looking file into something that runs.",
    steps: ["Add this header: X-Content-Type-Options: nosniff", "Check images, styles and downloads still work."],
    who: WEB_PERSON,
  },
  "csp-add": {
    why: "A content security policy limits the damage if someone manages to add bad code to a page. It's a later step, not a first one.",
    steps: ["Do the higher-priority fixes first.", "Start with Content-Security-Policy-Report-Only, which reports problems without blocking anything.", "Turn it on properly once the reports are clean."],
    who: WEB_PERSON,
  },
  "php-old": {
    why: "The version your site shows no longer gets security updates from the PHP project. Some hosts keep patching old versions themselves, so ask before assuming the worst.",
    steps: ["Ask your web host which PHP version you're on and whether they still patch it.", "Back up the site and test it on a supported version.", "Upgrade, then turn off the version display (expose_php = Off)."],
    who: WEB_PERSON,
  },
  "php-hide": {
    why: "Showing the exact version isn't a hole in itself, but it saves an attacker some work.",
    steps: ["Turn off the version display (expose_php = Off).", "Keep PHP updated as usual."],
    who: WEB_PERSON,
  },
  "dnssec-add": {
    why: "DNSSEC lets other systems check that answers about your domain haven't been tampered with. It's worth having, but not urgent.",
    steps: ["Ask your domain or DNS provider whether they support DNSSEC.", "Let them turn it on for you where possible. Set up by hand incorrectly, it can take your site and email offline."],
    who: DNS_PERSON,
  },
  "dnssec-broken": {
    why: "The tamper protection is on but doesn't add up, so many people may not be able to reach your site or email you.",
    steps: ["Contact your domain or DNS provider now and tell them DNSSEC validation is failing.", "This often happens after moving DNS providers. The old DS record needs replacing or removing."],
    who: DNS_PERSON,
  },
  "caa-add": {
    why: "A CAA record names the companies allowed to issue security certificates for you. It's a nice extra, not urgent.",
    steps: ["Ask your web host which certificate companies they use.", "Add a CAA record for each one. Missing one can stop your certificate renewing."],
    who: DNS_PERSON,
  },
};
