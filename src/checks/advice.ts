import type { AdviceId } from "./types.ts";

/** Steps for one common provider. Each url is the help page the steps came from. See docs/advice-sources.md. */
export interface Setup { name: string; steps: string[]; url: string }
export interface Advice {
  why: string;
  /** A made-up but realistic story. Honest about how likely it is. */
  example: string;
  seriousness: string;
  steps: string[];
  who: string;
  guide?: string;
  setups?: Setup[];
  /** How to tell it worked. */
  recheck: string;
}

/** Set to true only once a named person has read and approved every entry below. */
export const ADVICE_REVIEWED = false;

const DNS_PERSON = "Whoever looks after your domain or email";
const WEB_PERSON = "Whoever looks after your website, or your web host";
const EMAIL_GUIDE = "https://www.ownyouronline.govt.nz/business/get-protected/guides/preventing-your-email-from-being-spoofed/";
const HTTPS_GUIDE = "https://www.ownyouronline.govt.nz/business/get-protected/guides/benefits-of-using-https-across-your-website";
const COOKIE_GUIDE = "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie";
const CSP_GUIDE = "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP";

const DNS_RECHECK = "Run this check again. Changes to domain settings often show within a few hours, but can take up to 48 hours, and a few providers say 72. An old answer straight after a change is normal.";
const EMAIL_RECHECK = `${DNS_RECHECK} Then send a test email from each service you use and make sure it arrives in the inbox, not in spam.`;
const WEB_RECHECK = "Run this check again straight after the change. If the old result still shows, clear any website cache and try again. Then click through your main pages to make sure they still work.";
const TEST_SENDERS = "Send a test email from each service you use.";

// ---------- Where to add a domain setting ----------

const inDns = (name: string, value: string): Setup[] => {
  const root = name === "@";
  return [
    { name: "Cloudflare", url: "https://developers.cloudflare.com/dns/manage-dns-records/how-to/create-dns-records/", steps: ["In the Cloudflare dashboard, open the DNS Records page for your domain.", `Select Add record and choose TXT.`, `Name: ${name}. Content: ${value}.`, "Select Save."] },
    { name: "1st Domains", url: "https://faq.1stdomains.nz/content/2/8/en/how-do-i-configure-custom-dns-zone-records-for-my-domain-name.html", steps: ["Log in, open Manage Domains & Services and choose your domain.", "Open Manage DNS Zone Records and click Add Record.", `Choose TXT. Hostname: ${root ? "your main domain" : name}. Value: ${value}.`, "Save it."] },
    { name: "SiteHost", url: "https://kb.sitehost.nz/dns/dns-records", steps: ["In the SiteHost Control Panel, open DNS Zones and choose your domain.", "Check the template is Manual DNS Settings. Otherwise you can't edit the records.", `In the empty last row, enter the name ${name}, the type TXT and ${value}.`, "Select Save Changes."] },
    { name: "Crazy Domains", url: "https://www.crazydomains.co.nz/help/article/manage-dns-records-in-account-manager", steps: ["In Account Manager, find your domain, click Manage and open DNS Settings.", `Click Add Record, choose TXT and click Add.`, `Sub Domain: ${root ? "leave it empty" : name}. Content: ${value}.`, "Click Update. This works only if your domain uses Crazy Domains name servers."] },
    { name: "Squarespace domains", url: "https://support.squarespace.com/hc/en-us/articles/31120985010957-Add-DNS-records-for-email", steps: ["In your domains dashboard, choose your domain, then DNS, then DNS Settings.", "Scroll to Custom Records and add a record.", `Type: TXT. Name: ${name}. Text: ${value}.`, "Save it. If you see an Email Security preset, that's for domains that don't send email. Remove it only if you do send email."] },
    { name: "Wix", url: "https://support.wix.com/en/article/adding-or-updating-txt-records-in-your-wix-account", steps: ["In your Wix account, open Domains, then the Domain Actions icon, then Manage DNS Records.", `In the TXT section, click Add Record. Host name: ${root ? "leave it empty" : name}. Value: ${value}.`, "Save it. If your domain is connected to Wix by \"pointing\", add the record at your domain company instead."] },
  ];
};

const SPF_SETUPS: Setup[] = [
  { name: "Google Workspace", url: "https://knowledge.workspace.google.com/admin/security/set-up-spf", steps: ["You add this where your domain's DNS is managed, not in Google.", "If Google sends all your email, the record is: v=spf1 include:_spf.google.com ~all", "If other services send for you too, add their include: parts before ~all."] },
  { name: "Microsoft 365", url: "https://learn.microsoft.com/en-us/defender-office-365/email-authentication-spf-configure", steps: ["You add this where your domain's DNS is managed, not in Microsoft 365.", "If Microsoft sends all your email, the record is: v=spf1 include:spf.protection.outlook.com -all", "If other services send for you too, add their include: parts before the ending. Microsoft recommends -all once your list is complete. ~all is a gentler start."] },
  { name: "1st Domains email", url: "https://faq.1stdomains.nz/content/3/111/en/what-is-1st-domains-spf-record.html", steps: ["If 1st Domains hosts your email, the record is: v=spf1 include:_spf.1stdomains.co.nz ~all", "Open Manage DNS Zone Records. If there's already an SPF record, edit that one rather than adding another."] },
  { name: "Shopify", url: "https://help.shopify.com/en/manual/intro-to-shopify/initial-setup/setup-your-email", steps: ["For email Shopify sends from your address, you don't need to add Shopify to this list.", "In Shopify, go to Settings, Notifications, then Email domain authentication.", "Add every CNAME record it shows you to your domain. Those cover SPF and DKIM for Shopify's email."] },
];

/** Also useful when we couldn't find a DKIM key, which isn't a "fix" result. */
export const DKIM_SETUPS: Setup[] = [
  { name: "Google Workspace", url: "https://knowledge.workspace.google.com/admin/security/set-up-dkim", steps: ["In the Google Admin console, go to Apps, Google Workspace, Gmail, then Authenticate email. You need to be a super administrator.", "Choose your domain and click Generate New Record. Pick 2048-bit if your domain company allows it.", "Add the TXT record it shows you to your domain.", "Go back to Authenticate email and click Start authentication. It can take up to 48 hours to start working."] },
  { name: "Microsoft 365", url: "https://learn.microsoft.com/en-us/defender-office-365/email-authentication-dkim-configure", steps: ["Go to security.microsoft.com. Open Email & collaboration, Policies & rules, Threat policies, then Email authentication settings.", "Open the DKIM tab and try to switch your domain on. It will show an error the first time. That's expected.", "Click your domain and copy the two CNAME records it shows. Add both to your domain.", "Wait for Microsoft to find them, then switch on \"Sign messages for this domain with DKIM signatures\"."] },
  { name: "Shopify", url: "https://help.shopify.com/en/manual/intro-to-shopify/initial-setup/setup-your-email", steps: ["In Shopify, go to Settings, Notifications, then Email domain authentication.", "If you don't see any records, click Manual setup.", "Add every CNAME record it shows to your domain, then click \"I updated DNS records\"."] },
];

const DMARC_VALUE = "v=DMARC1; p=none; rua=mailto:reports@yourdomain.org.nz (with your own domain and an address you read)";
const DMARC_ROLLOUT: Setup[] = [
  { name: "Google Workspace", url: "https://knowledge.workspace.google.com/admin/security/set-up-dmarc", steps: ["Turn on SPF and DKIM first, then wait at least 48 hours.", "Set up a group or mailbox for the reports.", "Add the record where your domain's DNS is managed, not in Google. Start with p=none."] },
  { name: "Microsoft 365", url: "https://learn.microsoft.com/en-us/defender-office-365/email-authentication-dmarc-configure", steps: ["Turn on SPF and DKIM first.", "Use a shared mailbox or group for the reports, not one person's inbox.", "Add the record where your domain's DNS is managed, not in Microsoft 365.", "Start with p=none and watch the reports. Move to p=quarantine, then p=reject, checking the reports each time."] },
];

// ---------- Website settings ----------

const HTTPS_SETUPS: Setup[] = [
  { name: "Cloudflare", url: "https://developers.cloudflare.com/ssl/edge-certificates/additional-options/always-use-https/", steps: ["In the Cloudflare dashboard, open SSL/TLS and check the encryption mode. Full (strict) is the one to aim for, once your web host has a valid certificate of its own. Flexible and Off aren't secure all the way.", "Open Edge Certificates and turn on Always Use HTTPS.", "Don't also set up a redirect on your web server. The two can send visitors round in circles."] },
  { name: "WordPress", url: "https://make.wordpress.org/core/2021/02/22/improved-https-detection-and-migration-in-wordpress-5-7/", steps: ["Ask your web host to make sure your security certificate is working.", "In WordPress, open Tools, then Site Health, and look for the HTTPS status.", "If it offers a button to switch your site to HTTPS, use it. It changes both of your site's addresses, and undoes the change if it doesn't work.", "If the http address still opens afterwards, ask your host to add a permanent redirect to https."] },
  { name: "Squarespace", url: "https://support.squarespace.com/hc/en-us/articles/205815898", steps: ["Open the SSL panel for your site.", "Under Security preference, choose Secure, and tick HSTS Secure.", "Save. It can take up to 48 hours."] },
  { name: "Shopify", url: "https://help.shopify.com/en/manual/domains/managing-domains/secure-connections", steps: ["Shopify sends visitors to https by itself once your domain is connected properly.", "Check that your domain shows as Connected in Shopify. After you connect it, this can take up to 48 hours."] },
  { name: "SiteHost Cloud Containers", url: "https://kb.sitehost.nz/cloud-containers/containers/ssl", steps: ["In the Control Panel, open Containers, choose yours and enable SSL.", "The usual redirect rules may not work there. Use the Apache or Nginx example on SiteHost's help page."] },
];

const HSTS_SETUPS: Setup[] = [
  { name: "Cloudflare", url: "https://developers.cloudflare.com/ssl/edge-certificates/additional-options/http-strict-transport-security/", steps: ["In the Cloudflare dashboard, open SSL/TLS, then Edge Certificates.", "Choose Enable HSTS, read the warning and accept it.", "Start with a short Max Age, such as one month. Leave subdomains and Preload off unless someone technical has checked them.", "Save. Raise the Max Age to 12 months once all is well."] },
  { name: "Squarespace", url: "https://support.squarespace.com/hc/en-us/articles/205815898", steps: ["Open the SSL panel for your site.", "Choose Secure and tick HSTS Secure.", "Save. It can take up to 48 hours."] },
];

const MIXED_SETUPS: Setup[] = [
  { name: "Cloudflare", url: "https://developers.cloudflare.com/ssl/edge-certificates/additional-options/automatic-https-rewrites/", steps: ["In the Cloudflare dashboard, open SSL/TLS, then Edge Certificates.", "Turn on Automatic HTTPS Rewrites.", "This doesn't catch everything, so correct the addresses on the page as well."] },
  { name: "Shopify", url: "https://help.shopify.com/en/manual/domains/managing-domains/secure-connections", steps: ["Look for pictures, video or fonts that load from outside Shopify.", "Upload them to Shopify, or change their addresses to https://."] },
];

const UPDATE_SETUPS: Setup[] = [
  { name: "WordPress", url: "https://wordpress.org/documentation/article/updating-wordpress/", steps: ["Back up the site first.", "Check your plugins and theme work with the new version.", "Open Dashboard, then Updates, and click Update Now.", "Look for any plugin and theme updates that are left, then check the site."] },
  { name: "WordPress plugins and themes", url: "https://wordpress.org/documentation/article/plugins-themes-auto-updates/", steps: ["Make sure you have regular automatic backups.", "On the Plugins screen, click \"Enable auto-updates\" beside each plugin.", "For themes, open Appearance, click the theme and choose \"Enable auto-updates\"."] },
  { name: "PHP on a WordPress site", url: "https://wordpress.org/support/update-php/", steps: ["Back up the site, then update WordPress, your theme and your plugins.", "In WordPress, open Tools, Site Health, Info, then Server to see your PHP version.", "Change the version in your web host's settings, or ask the host to do it. Try it on a test copy first if you can.", "Check the site. If something breaks, switch back and ask for help."] },
];

/** Written in advance. No text here is generated when a check runs. */
export const ADVICE: Record<AdviceId, Advice> = {
  "spf-add": {
    why: "Without this list, other mail systems have a harder time telling your real email from a fake sent in your name.",
    example: "Someone emails a charity's supporters from what looks like the charity's own address, asking them to use a new bank account. With no list, a mail system has less to go on when deciding it's a fake. Fake emails like this are common. Whether anyone picks your name is mostly luck.",
    seriousness: "Serious, because it affects people who trust you. Aim to fix it this week.",
    steps: [
      "List every service that sends email for you: your mailbox, newsletters, accounting software, website forms.",
      "Look up the SPF setting in each service's help pages.",
      "Add one TXT record to your domain that covers them all, and make this the very last part: ~all",
      "If you never send email from this domain, use this instead: v=spf1 -all",
    ],
    who: DNS_PERSON, guide: EMAIL_GUIDE, recheck: EMAIL_RECHECK,
    setups: [...SPF_SETUPS, ...inDns("@", "the SPF record you worked out")],
  },
  "spf-merge": {
    why: "Only one SPF record is allowed. With more than one, mail systems treat them all as broken.",
    example: "A sports club adds a newsletter service and pastes in a second record. From then on neither record counts, and some of its real invoices start landing in spam. This is one of the easiest mistakes to make when adding a new service.",
    seriousness: "Serious, because it can affect your real email as well as fakes. Fix it this week.",
    steps: ["Make one TXT record that starts with v=spf1 and lists every sender from all of them.", "Keep only one \"all\", as the very last part. Anything after it is ignored, which can stop your real email.", "Delete the extras.", TEST_SENDERS],
    who: DNS_PERSON, setups: SPF_SETUPS, recheck: EMAIL_RECHECK,
  },
  "spf-ending": {
    why: "The record doesn't tell mail systems to be suspicious of senders that aren't on your list.",
    example: "A small trades business lists its real senders but leaves the ending open. When a stranger sends a fake invoice in its name, the list has nothing to say about it. The fake may still be caught in other ways, but your list isn't helping.",
    seriousness: "Worth fixing soon. If your record ends in +all, fix it now, because that says anyone may send as you.",
    steps: ["Check the list covers every service that sends email for you.", "Make the last part of the record: ~all", "Once your real email is arriving fine, consider: -all"],
    who: DNS_PERSON, guide: EMAIL_GUIDE, setups: SPF_SETUPS, recheck: EMAIL_RECHECK,
  },
  "spf-open": {
    why: "That part matches everyone, or millions of addresses that aren't yours, so the rest of the list makes little difference.",
    example: "Someone adds a range that covers every internet address to get one stubborn printer sending email. It works, but now anyone's email passes the same check, including a scammer's.",
    seriousness: "Serious, because it can make fakes look genuine to other mail systems. Fix it this week.",
    steps: ["Find the entry shown above and work out what it was added for.", "Replace it with the exact text from that service's help pages, or the one address that needs it. If more than one entry is shown, check each of them.", "If it leads to someone else's list, tell them it lets far too many senders in, and remove it if you don't need them.", TEST_SENDERS],
    who: DNS_PERSON, setups: SPF_SETUPS, recheck: EMAIL_RECHECK,
  },
  "spf-lookups": {
    why: "SPF allows at most 10 lookups. Past that, mail systems can treat the whole record as broken.",
    example: "Over the years a charity adds a newsletter tool, a donations platform and a booking system to its list. One more tips it over the limit, and some receipts to donors stop arriving. It creeps up on organisations that use a lot of services.",
    seriousness: "Moderate. Your email may be mostly fine today, but it can fail without warning. Fix it in the next few weeks.",
    steps: ["Remove services you no longer use.", "Ask each service whether it can send from a subdomain, such as news.yourdomain. A subdomain has its own list and its own limit.", "Be careful with replacing entries by fixed number addresses. They can change without anyone telling you."],
    who: DNS_PERSON, recheck: EMAIL_RECHECK,
    setups: [{ name: "Microsoft 365", url: "https://learn.microsoft.com/en-us/defender-office-365/email-authentication-spf-configure", steps: ["Keep include:spf.protection.outlook.com as it is. Microsoft advises against swapping it for number addresses, because they change often.", "Move bulk senders, such as newsletters, to a subdomain with its own SPF record."] }],
  },
  "spf-broken": {
    why: "That part leads to a list that is missing or has a mistake in it, so mail systems can treat your whole record as broken.",
    example: "A community trust stopped using a mailing service years ago, and the service has since closed. Its entry now leads nowhere, and some mail systems give up on the whole list. Usually nobody notices until email starts going missing.",
    seriousness: "Moderate. It can affect your real email, so fix it in the next week or two.",
    steps: ["Find the entry shown above.", "If you no longer use that service, remove it.", "If you do, compare it with the service's help pages. If it matches, tell the service its SPF record is broken."],
    who: DNS_PERSON, setups: SPF_SETUPS, recheck: EMAIL_RECHECK,
  },
  "spf-syntax": {
    why: "One mistake can make mail systems ignore the whole list.",
    example: "A stray space slips in when someone copies the record from an email. It looks fine at a glance, but mail systems can't read it, so the list does nothing. Typing slips like this are common and quick to fix.",
    seriousness: "Serious but simple. Your list may not be working at all, so fix it this week.",
    steps: ["Look at the part shown above. A stray space, a missing name, or = where there should be : are the usual causes.", "Compare it with the exact text in your email provider's help pages.", TEST_SENDERS],
    who: DNS_PERSON, setups: SPF_SETUPS, recheck: EMAIL_RECHECK,
  },
  "spf-after-all": {
    why: "Mail systems stop reading at \"all\", so senders listed after it may have their email treated as fake.",
    example: "An office manager adds the new accounting software to the end of the list, after \"all\". Mail systems never read that far, so invoices from the software start landing in customers' spam. The fix is just a change of order.",
    seriousness: "Serious for your own email, because real messages may be going missing now. Fix it this week.",
    steps: ["Move every sender in front of the first \"all\".", "Keep that first \"all\" as the last part and delete any others.", TEST_SENDERS],
    who: DNS_PERSON, recheck: EMAIL_RECHECK,
  },
  "spf-redirect": {
    why: "Your record hands over to another one, so that's where the ending has to be fixed. Adding \"all\" to yours would switch the other list off and could stop your real email.",
    example: "A branch of a national charity uses head office's list, and head office left the ending open. Fake email in the branch's name gets no extra suspicion, and the branch can't fix it alone.",
    seriousness: "Worth raising soon with whoever runs the other list. Don't rush a change to your own record.",
    steps: ["Don't add anything to your own record yet.", "Ask whoever runs the address after redirect= to make their record end with: ~all"],
    who: DNS_PERSON, recheck: DNS_RECHECK,
  },
  "spf-redirect-open": {
    why: "Your record hands over to another one, and that one lets far too many senders through. The fix has to happen there.",
    example: "A branch of a national charity uses head office's list. Someone at head office added a range that covers most of the internet, so a scammer's email in the branch's name passes the same check as the real thing.",
    seriousness: "Serious, because it can make fakes look genuine to other mail systems. Raise it this week with whoever runs the other list.",
    steps: ["Don't add anything to your own record yet.", "Ask whoever runs the address after redirect= to look for +all, a very wide range, or an included list with the same problem, and to take it out.", "If they can't fix it soon, ask your email provider what your own list should say instead.", TEST_SENDERS],
    who: DNS_PERSON, recheck: DNS_RECHECK,
  },
  "dmarc-add": {
    why: "DMARC tells other mail systems what to do with email that pretends to be from you. Without it, they decide for themselves.",
    example: "Someone sends a business's customers an invoice that shows the business's real email address, but with a different bank account. With no DMARC policy, each mail system makes its own call, and some let it through. Invoice scams are a real problem, but most small organisations won't run into one often.",
    seriousness: "Serious, because it's the main defence against people using your exact address. Start this week. Finishing properly takes a few weeks.",
    steps: [
      "Set up SPF and DKIM first.",
      "Add a TXT record named _dmarc, using your own address for reports: v=DMARC1; p=none; rua=mailto:reports@yourdomain.org.nz",
      "Read the reports for a few weeks and fix any of your own email that fails.",
      "Then change p=none to p=quarantine, and later p=reject.",
      "If you never send email from this domain, you can go straight to: v=DMARC1; p=reject;",
    ],
    who: DNS_PERSON, guide: EMAIL_GUIDE, recheck: `${DNS_RECHECK} Reports usually start arriving a day or so after the record is live. While the policy is p=none, this check will still suggest a next step.`,
    setups: [...DMARC_ROLLOUT, ...inDns("_dmarc", DMARC_VALUE)],
  },
  "dmarc-merge": {
    why: "Only one DMARC record is allowed. With more than one, mail systems ignore them.",
    example: "An IT provider sets up one record, then a newsletter tool asks for another. The two cancel each other out, and fake email is treated as if there were no policy. People often believe they're covered when this happens.",
    seriousness: "Serious but quick to fix. Until then your policy isn't doing anything.",
    steps: ["Compare the records and decide which policy you want. Keep the stricter one only if you know your real email passes.", "If you want reports sent to two places, put both addresses in one rua= part with a comma between them.", "Delete the others, so only one record is left."],
    who: DNS_PERSON, recheck: DNS_RECHECK,
  },
  "dmarc-policy": {
    why: "The record is there but doesn't contain a policy mail systems will recognise.",
    example: "A volunteer sets up the record from memory and types \"p=block\", which isn't one of the choices. Everyone thinks fake email is being stopped, but mail systems may ignore the instruction.",
    seriousness: "Serious, because it looks finished but may be doing nothing. It's usually a small edit.",
    steps: ["Make sure the record starts with v=DMARC1; with capitals and the semicolon, then has a policy: p=none, p=quarantine or p=reject.", "If it has an sp= or np= part, that has to be one of the same three words.", "Start with p=none if you aren't sure all your real email passes."],
    who: DNS_PERSON, setups: DMARC_ROLLOUT, recheck: DNS_RECHECK,
  },
  "dmarc-enforce": {
    why: "Watching first is the right way to start, but on its own it doesn't ask mail systems to stop email that pretends to be from you.",
    example: "A charity set its record to watch and then forgot about it. A year later the reports show strangers sending as the charity, but nothing asks mail systems to stop them. This is very common, because the last step is easy to put off.",
    seriousness: "Moderate. You've done the hard part. Plan the next step for the coming month, and don't skip checking the reports.",
    steps: ["Check your DMARC reports to see that your real email passes.", "Fix anything of yours that fails.", "Change the policy to p=quarantine, and later p=reject."],
    who: DNS_PERSON, guide: EMAIL_GUIDE, setups: DMARC_ROLLOUT, recheck: EMAIL_RECHECK,
  },
  "dmarc-partial": {
    why: "Your policy is in testing or covers only part of your email, so some fakes are still let through.",
    example: "A business set its policy to cover a quarter of email while it tested, then got busy. Most fakes using its address are still treated as if there were no firm policy.",
    seriousness: "Moderate. Finish the job in the next few weeks, once your reports look clean.",
    steps: ["Check your reports show your real email passing.", "Remove the pct or t=y setting so the policy covers everything."],
    who: DNS_PERSON, setups: DMARC_ROLLOUT, recheck: EMAIL_RECHECK,
  },
  "dmarc-subdomains": {
    why: "Someone could still send fake email from an address on a subdomain, like accounts@pay.yourdomain.",
    example: "A customer gets an invoice from accounts@pay.yourdomain. You never sent it, but it looks official, and your policy says to let it through. Scammers do look for gaps like this, though plain copies of your main address are more common.",
    seriousness: "Moderate. Your main address is covered, so fix this in the next few weeks.",
    steps: ["Check whether you send real email from any subdomains, and that it passes.", "Then remove the sp=none or np=none setting, so subdomains follow your main policy."],
    who: DNS_PERSON, recheck: EMAIL_RECHECK,
  },
  "dkim-weak": {
    why: "A short signing key can be broken, letting someone sign email as you.",
    example: "Someone with enough skill works out a business's short key and sends email that carries its genuine signature. That takes real effort, so it's unlikely for a small organisation. But a newer key removes the risk.",
    seriousness: "Serious in what it would allow, but not likely this week. Fix it this month.",
    steps: ["Find which service uses the key. The name shown above is a clue: google is usually Google, and selector1 or selector2 is usually Microsoft.", "Ask your email provider to create a new 2048-bit DKIM key.", "Publish the new key, switch to it, then remove the old one a week or so later."],
    who: DNS_PERSON, recheck: `${EMAIL_RECHECK} Don't remove the old key until the new one is in use.`,
    setups: [
      DKIM_SETUPS[0]!,
      { name: "Microsoft 365", url: "https://learn.microsoft.com/en-us/defender-office-365/email-authentication-dkim-configure", steps: ["This one needs an administrator who uses Exchange Online PowerShell.", "Run: Rotate-DkimSigningConfig -Identity yourdomain.org.nz -KeySize 2048", "The new key starts signing after four days.", "The first change upgrades only one of your two keys. Run it again after that to upgrade the other."] },
    ],
  },
  "mx-broken": {
    why: "The mail servers listed for your domain couldn't be found, so email to you may bounce.",
    example: "After changing email provider, a club's domain still points to the old company's server, which has been switched off. Messages from members bounce, and the club finds out only when someone phones.",
    seriousness: "Urgent if you use email at this domain. You may be missing messages right now.",
    steps: ["Compare your MX records with your email provider's setup page.", "Correct or remove the entry shown above."],
    who: DNS_PERSON, recheck: `${DNS_RECHECK} Then send yourself an email from an outside address and check that it arrives.`,
  },
  "mtasts-add": {
    why: "Email between mail systems is usually private on the way, but not always guaranteed to be. MTA-STS asks other systems to deliver to you only over a private connection.",
    example: "Someone who controls part of the network between two mail systems tricks them into sending a message without protection, and reads it. That's rare, and small organisations are seldom the target. It matters more if people email you health or legal details.",
    seriousness: "Low. It's a nice extra once SPF, DKIM and DMARC are sorted.",
    steps: [
      "Leave this until SPF, DKIM and DMARC are done.",
      "Put a small rules file on a secure web address: https://mta-sts.yourdomain/.well-known/mta-sts.txt",
      "List your mail servers in it and start with: mode: testing",
      "Once the file is up, add a TXT record named _mta-sts: v=STSv1; id=20270101000000",
      "When all is well, change the file to mode: enforce and change the id. If you change email provider later, update this file first, or email to you could be refused.",
    ],
    who: DNS_PERSON, recheck: `${DNS_RECHECK} We only read the record, so open the rules file in your browser yourself to check it loads.`,
    setups: [
      { name: "Microsoft 365", url: "https://learn.microsoft.com/en-us/exchange/security-and-compliance/enhance-mail-flow-using-strict-transport-security", steps: ["Microsoft can't host the rules file for you. You need your own secure web address for it.", "In the file, use this line for your mail server: mx: *.mail.protection.outlook.com", "Start in testing mode. After checking it, switch to enforce and change the id in the record."] },
      { name: "Google Workspace", url: "https://knowledge.workspace.google.com/admin/gmail/advanced/turn-on-mta-sts-and-tls-reporting", steps: ["Set up a mailbox for the reports and add the TLS reporting record first.", "Then add the _mta-sts record where your domain's DNS is managed, not in Google.", "The id can be up to 32 letters and numbers. The date and time works well."] },
    ],
  },
  "mtasts-broken": {
    why: "Mail systems skip a record they can't read, or more than one record, so the protection isn't working.",
    example: "Someone updates the record and leaves the old one in place. Mail systems see two, ignore both and deliver as if there were none. Email still arrives, so nobody notices.",
    seriousness: "Low. Your email still works, but the extra protection doesn't.",
    steps: ["Keep one TXT record named _mta-sts and delete any others.", "It should look like this: v=STSv1; id=20270101000000", "The id can have only letters and numbers, up to 32 of them. No dashes or spaces.", "Check the rules file still lists your current mail servers before you fix the record."],
    who: DNS_PERSON, guide: "https://www.rfc-editor.org/rfc/rfc8461.txt", recheck: DNS_RECHECK,
  },
  "tlsrpt-add": {
    why: "This asks other mail systems to tell you when they couldn't deliver to you over a private connection. It doesn't block anything.",
    example: "A mail server's certificate runs out, and some senders can't connect to it privately. With reports switched on, the IT person hears about it from the reports instead of from an annoyed supporter. Most weeks the reports will say nothing is wrong.",
    seriousness: "Low. It's mainly useful alongside MTA-STS, and only if someone will read the reports.",
    steps: ["Choose a mailbox that someone will look at. Reports are files meant for software, so your IT person may prefer a reporting service.", "Add a TXT record named _smtp._tls: v=TLSRPTv1; rua=mailto:reports@yourdomain.org.nz"],
    who: DNS_PERSON, recheck: DNS_RECHECK,
    setups: [
      { name: "Google Workspace", url: "https://knowledge.workspace.google.com/admin/gmail/advanced/turn-on-mta-sts-and-tls-reporting", steps: ["Set up a mailbox for the reports.", "Add the record where your domain's DNS is managed, not in Google.", "Allow up to 24 hours for it to take effect."] },
      ...inDns("_smtp._tls", "v=TLSRPTv1; rua=mailto:reports@yourdomain.org.nz (with your own address)"),
    ],
  },
  "tlsrpt-broken": {
    why: "Mail systems skip a record they can't read, or more than one record, so you won't get the reports.",
    example: "The record has a plain email address without \"mailto:\" in front. It looks right, but mail systems can't use it, so a quiet inbox gets mistaken for good news.",
    seriousness: "Low. Your email isn't affected. You're only missing reports.",
    steps: ["Keep one TXT record named _smtp._tls and delete any others.", "It should look like this: v=TLSRPTv1; rua=mailto:reports@yourdomain.org.nz", "Check the address starts with mailto: or https://"],
    who: DNS_PERSON, guide: "https://www.rfc-editor.org/rfc/rfc8460.txt", recheck: DNS_RECHECK,
  },
  "https-downgrade": {
    why: "People who use the secure address are sent back to one that isn't secure.",
    example: "Someone fills in a charity's contact form on shared wifi. Because the site sent them to the unprotected address, another person on that network could read what they typed. That takes someone nearby with bad intentions, so it isn't an everyday event, but browsers also warn visitors that the site is \"not secure\".",
    seriousness: "Serious. Every visitor is affected, and it's usually a simple setting. Fix it this week.",
    steps: ["Check your website's main address is set to https://.", "Look for a redirect rule that points to http:// and correct it."],
    who: WEB_PERSON, guide: HTTPS_GUIDE, setups: HTTPS_SETUPS, recheck: `${WEB_RECHECK} Your address should start with https:// and stay that way.`,
  },
  "redirect-add": {
    why: "People who type your address without https can land on a version others on the same network could read or change.",
    example: "A supporter follows an old http link to a donation page while on cafe wifi. Someone on the same network could change what the page shows, including the account number. It's uncommon, but the fix is often a single switch.",
    seriousness: "Serious but usually easy. Fix it this week.",
    steps: ["Check the site works properly at https://.", "Turn on \"Force HTTPS\" or \"Always use HTTPS\" in your hosting settings, or ask your host to add a permanent redirect."],
    who: WEB_PERSON, guide: HTTPS_GUIDE, setups: HTTPS_SETUPS, recheck: `${WEB_RECHECK} You can also type your address with http:// in front. It should change to https:// by itself.`,
  },
  "hsts-add": {
    why: "This setting tells browsers to use only the secure version of your site on later visits.",
    example: "A regular visitor types your address on public wifi. Without this setting, their browser may try the unprotected address first, which gives someone on that network a brief chance to step in. That's unlikely for any one visitor.",
    seriousness: "Moderate. Do it after your http address redirects properly. There's no need to rush, because a mistake can lock visitors out.",
    steps: [
      "Make sure every page works over https://.",
      "Add this header and check nothing breaks for a few days: Strict-Transport-Security: max-age=300",
      "Browsers remember this setting, so raise it in stages. Aim for: max-age=31536000",
      "Leave out includeSubDomains and preload unless someone technical has checked every subdomain.",
    ],
    who: WEB_PERSON, setups: HSTS_SETUPS, recheck: `${WEB_RECHECK} While max-age is short, this check will still suggest raising it.`,
  },
  "hsts-longer": {
    why: "The setting is on, but browsers forget it too quickly for it to help much.",
    example: "A donor visits once a year at appeal time. If browsers remember the setting for only a week, it has worn off long before they come back.",
    seriousness: "Low. You've already done the main step. Raise it when you're next changing the site.",
    steps: ["If the site has been fine over https://, raise max-age to 31536000 (one year)."],
    who: WEB_PERSON, setups: HSTS_SETUPS, recheck: WEB_RECHECK,
  },
  "framing-add": {
    why: "Another site could load yours invisibly and trick people into clicking things on it.",
    example: "Someone builds a \"win a prize\" page with a hidden copy of your site on top. A staff member who is signed in clicks for the prize and really clicks a button on your site. It's rare, and matters most if people sign in or make changes on your site.",
    seriousness: "Moderate if people sign in to your site. Low if it's only pages to read.",
    steps: ["If your site already sends a Content-Security-Policy, add frame-ancestors 'self' to it rather than sending a second one. If not, add this header: Content-Security-Policy: frame-ancestors 'self'", "If another site is meant to show yours inside it, such as a partner's booking page, list its address there too."],
    who: WEB_PERSON, guide: CSP_GUIDE, recheck: `${WEB_RECHECK} If a partner shows your site inside theirs, check that still works.`,
  },
  "nosniff-add": {
    why: "This stops browsers guessing file types, which can turn a harmless-looking file into something that runs.",
    example: "A site lets people upload pictures. Someone uploads a file that's really a script, and a browser guesses wrongly and runs it. Modern browsers are careful about this, so it's unlikely, and mainly matters if your site accepts files.",
    seriousness: "Low. It's a quick tidy-up for the next time someone is working on the site.",
    steps: ["Add this header: X-Content-Type-Options: nosniff", "Check images, styles and downloads still work."],
    who: WEB_PERSON, recheck: WEB_RECHECK,
    setups: [{ name: "Cloudflare", url: "https://developers.cloudflare.com/ssl/edge-certificates/additional-options/http-strict-transport-security/", steps: ["In the Cloudflare dashboard, open SSL/TLS, then Edge Certificates.", "The No-Sniff Header switch is with the HSTS settings. Read our HSTS advice first, because those settings are remembered by browsers.", "Turn on No-Sniff Header and save."] }],
  },
  "csp-add": {
    why: "A content security policy limits the damage if someone manages to add bad code to a page. It's a later step, not a first one.",
    example: "A plugin on a shop's site is broken into, and it tries to load a script that copies what customers type. A good policy can stop the browser loading that script. Break-ins through plugins do happen, but keeping plugins updated does more to prevent them.",
    seriousness: "Low for now. It takes care to set up and can break a site if rushed.",
    steps: ["Do the higher-priority fixes first.", "Ask a web developer to help. The policy has to list everything your pages load.", "Start with Content-Security-Policy-Report-Only, which reports problems without blocking anything.", "Turn it on properly once the reports are clean."],
    who: WEB_PERSON, guide: CSP_GUIDE, recheck: `${WEB_RECHECK} The report-only version doesn't count as a pass here, because it doesn't block anything.`,
  },
  "cookies-secure": {
    why: "A cookie is a small note a website asks the browser to keep. Without the Secure setting, the browser may also send it over a connection others can read.",
    example: "Someone signed in to a members' area opens an old http link on shared wifi. Their browser sends the sign-in cookie without protection, and a person on that network copies it. That needs several things to line up, so it's unlikely. For cookies that only count visits, little is at stake.",
    seriousness: "Low for most sites. Move it up the list if people sign in or buy things on yours.",
    steps: ["Look at the cookie names shown above and work out what sets them: your website, a plugin or your host.", "Update that plugin or software first. That may be enough.", "Ask your developer or host to add the Secure setting to each cookie."],
    who: WEB_PERSON, guide: COOKIE_GUIDE, recheck: `${WEB_RECHECK} If people sign in or shop on your site, test both.`,
  },
  "cookies-httponly": {
    why: "A sign-in cookie works a bit like a key. Without the HttpOnly setting, any script on the page can read it.",
    example: "A chat widget on a club's site gets broken into and starts copying cookies. If a sign-in cookie can be read, someone could use it to act as that member. We're going by the cookie's name, so it may turn out to be harmless.",
    seriousness: "Low to moderate. It matters only if the cookie really is used for signing in, so ask first.",
    steps: ["Ask your developer or host whether the cookies shown above are used for signing in.", "If they are, ask for the HttpOnly setting to be added.", "If a script on the page needs to read the cookie, leave it as it is and ask them to explain why."],
    who: WEB_PERSON, guide: COOKIE_GUIDE, recheck: `${WEB_RECHECK} Sign in and out to make sure that still works.`,
  },
  "mixed-active": {
    why: "Part of your page is asked for without protection. Browsers usually refuse to load scripts, styles and frames that way, so something may be missing or broken for visitors.",
    example: "A charity moved to https, but its donation form still loads from an old http address. Browsers block it, and supporters see an empty space where the form should be. A lost donation is far more likely here than an attack.",
    seriousness: "Moderate. Something on your homepage may not be working, so look at it this week.",
    steps: ["Find the parts shown above in your page, theme or plugin settings.", "Change each address from http:// to https:// and check it still loads.", "If there's no https version, remove it or use another service.", "For lots of old addresses, your developer can add this to your site's Content-Security-Policy: upgrade-insecure-requests"],
    who: WEB_PERSON, guide: HTTPS_GUIDE, setups: MIXED_SETUPS, recheck: `${WEB_RECHECK} Look closely at any forms, maps, videos or widgets.`,
  },
  "mixed-passive": {
    why: "Some pictures, sound or video are asked for without protection. Browsers often fix this by themselves, but not always, so some may not show.",
    example: "An old news post on the homepage uses a photo with an http address. Some visitors see a gap where the photo should be. It looks untidy, but there's little danger in it.",
    seriousness: "Low. Tidy it up when you're next editing the site.",
    steps: ["Find the pictures or media shown above.", "Change each address from http:// to https://, or upload the file to your own site."],
    who: WEB_PERSON, guide: HTTPS_GUIDE, setups: MIXED_SETUPS, recheck: `${WEB_RECHECK} Check that the pictures and videos show.`,
  },
  "mixed-form": {
    why: "What people type in this form is sent without protection, so others on the same network could read or change it.",
    example: "Someone on library wifi fills in your contact form with their name, phone number and why they need help. Another person on that network could read it. It takes someone looking for it, but people trust you with those details.",
    seriousness: "Serious, because it involves other people's information. Fix it as soon as you can. If the form asks for private details, take it down until then.",
    steps: ["Find the form that sends to the address shown above.", "Change the address it sends to from http:// to https://.", "If that service doesn't work over https, use a different form tool.", "Send a test message to make sure it still arrives."],
    who: WEB_PERSON, guide: HTTPS_GUIDE, recheck: `${WEB_RECHECK} Fill in the form yourself and check that the message arrives.`,
  },
  "software-unsupported": {
    why: "The makers' support for the version your site shows has ended, according to endoflife.date, which tracks support dates. Your web host may still be adding fixes, so ask before assuming the worst.",
    example: "A flaw is found in an old version of the software behind a club's website. The makers don't fix that version any more, so people using automatic tools keep trying it on every site they can find. Those tools don't care how small you are. But an old version number alone doesn't mean your site can be broken into.",
    seriousness: "Moderate to serious. Ask your host or developer about it this week, and plan the upgrade rather than rushing it.",
    steps: ["Ask your web host or developer which version you're really on, and whether anyone still patches it.", "Back up the site and check you can restore it.", "Test the newer version on a copy of the site if you can.", "Upgrade, then check that forms, checkout and sign-in still work."],
    who: WEB_PERSON, setups: UPDATE_SETUPS, recheck: "Run this check again after the upgrade. If the old version still shows, clear any website cache first. If the version no longer shows at all, that's normal. Ask your host to confirm it.",
  },
  "software-update": {
    why: "A newer version is out than the one your site shows. Updates often fix security problems as well as adding features.",
    example: "A plugin's makers fix a flaw and publish the details. Within days, automatic tools start looking for sites that haven't updated. Small sites are usually found by chance, not chosen. Being behind on updates is what makes the difference.",
    seriousness: "Moderate. For a website system or its plugins, aim for the next week or two. Code libraries can usually wait for your next round of changes. Go sooner if the makers call it a security update.",
    steps: ["Back up the site.", "Update the software shown above, or ask your web person to do it.", "Turn on automatic updates if you have regular backups.", "Decide who checks for updates each month, so it doesn't get forgotten."],
    who: WEB_PERSON, setups: UPDATE_SETUPS, recheck: "Run this check again after the update. If the old version still shows, clear any website cache first. Then check that forms, checkout and sign-in still work.",
  },
  "dnssec-add": {
    why: "DNSSEC lets other systems check that answers about your domain haven't been tampered with. It's worth having, but not urgent.",
    example: "Someone feeds a network false directions, so people who type your address end up at a copy of your site. That's rare and takes skill, and https already helps to catch it.",
    seriousness: "Low. Done wrongly it can take your site and email offline, so get it done carefully or leave it for now.",
    steps: ["Ask your domain or DNS provider whether they support DNSSEC.", "If your website is on Wix but you bought the domain elsewhere, leave this off. Wix says it can get in the way.", "Let them turn it on for you where possible. Set up by hand incorrectly, it can take your site and email offline.", "If you move your domain or DNS later, turn DNSSEC off first and wait a couple of days."],
    who: DNS_PERSON, recheck: `${DNS_RECHECK} Check that your website and email still work from a phone on mobile data too.`,
    setups: [
      { name: "Cloudflare", url: "https://developers.cloudflare.com/dns/dnssec/", steps: ["In the Cloudflare dashboard, open the DNS Settings page and click Enable DNSSEC.", "Copy the DS record details it shows you.", "Add them at the company where you registered your domain. If they don't list Algorithm 13, look for \"ECDSA Curve P-256 with SHA-256\"."] },
      { name: "1st Domains", url: "https://faq.1stdomains.nz/content/2/51/en/how-do-i-enable-dnssec-ds-records.html", steps: ["This works only if your DNS is with another provider that supports DNSSEC, such as Cloudflare.", "Get the DS record from that provider.", "Open Manage Domains & Services, choose your domain and click Enable DNSSEC under Name Server Delegation.", "Paste in the DS record and click Enable DNSSEC. Allow up to 48 hours."] },
      { name: "Squarespace domains", url: "https://support.squarespace.com/hc/en-us/articles/31094668921229-DNSSEC-for-Squarespace-domains", steps: ["In your domains dashboard, choose your domain, then DNS, then DNSSEC.", "Switch on DNS Security Extensions."] },
      { name: "SiteHost", url: "https://kb.sitehost.nz/domains/transferring/dnssec-issues", steps: ["SiteHost says it doesn't support DNSSEC, so leave this one if SiteHost runs your DNS.", "If you're moving a domain to SiteHost, turn DNSSEC off at your current company first."] },
    ],
  },
  "dnssec-broken": {
    why: "The tamper protection is on but doesn't add up, so many people may not be able to reach your site or email you.",
    example: "A business moves its DNS to a new company, but the old security record stays behind. Some customers can open the website and others get an error, depending on their internet provider. It's confusing, because it may work fine in your own office.",
    seriousness: "Urgent. People may be unable to reach you now. Contact your provider today.",
    steps: ["Contact your domain or DNS provider now and tell them DNSSEC validation is failing.", "This often happens after moving DNS providers. The old DS record needs replacing or removing."],
    who: DNS_PERSON, recheck: "Run this check again a few hours after the fix. The old record can linger for a day or two, so some people may still have trouble until then.",
    setups: [
      { name: "1st Domains", url: "https://faq.1stdomains.nz/content/2/50/en/how-do-i-update-or-disable-dnssec.html", steps: ["Open Manage Domains & Services and choose your domain.", "Under Name Server Delegation, click Manage DNSSEC.", "Paste in the new DS record from your DNS provider and click Update DNSSEC. If your provider doesn't use DNSSEC, click Disable DNSSEC.", "Allow up to 48 hours."] },
      { name: "Cloudflare", url: "https://developers.cloudflare.com/dns/dnssec/", steps: ["If Cloudflare runs your DNS, open DNS Settings and click DS record to see the right details.", "Compare them with what's listed at the company where you registered your domain.", "To turn DNSSEC off, remove the DS record at that company first. Leave Cloudflare's side on until the old record has expired."] },
    ],
  },
  "caa-add": {
    why: "A CAA record names the companies allowed to issue security certificates for you. It's a nice extra, not urgent.",
    example: "Someone tricks a certificate company into giving them a certificate for your address, which helps a fake copy of your site look real. That's rare. This record tells other certificate companies to say no.",
    seriousness: "Low. If you're not sure who issues your certificates, it's better to leave this than to guess.",
    steps: ["Ask your web host which certificate companies they use.", "Add a CAA record for each one. Missing one can stop your certificate renewing.", "If your website is on Wix, skip this. Wix doesn't support CAA records."],
    who: DNS_PERSON, recheck: `${DNS_RECHECK} Ask your host to confirm that your certificate can still renew.`,
    setups: [
      { name: "Cloudflare", url: "https://developers.cloudflare.com/ssl/edge-certificates/caa-records/", steps: ["Open the DNS Records page and select Add record.", "Choose CAA, enter your domain as the name, pick a tag and enter the certificate company's domain.", "Save, and repeat for each company. If you use Cloudflare's own certificates, it adds the records it needs for those by itself."] },
      { name: "Squarespace domains", url: "https://support.squarespace.com/hc/en-us/articles/31109217782541-DNS-records-for-security", steps: ["Open DNS Settings for your domain, scroll to Custom Records and click Add record.", "Type: CAA. Name: @. Data in this format: 0 issue \"example.org\", with your certificate company's domain.", "Save it."] },
      { name: "Crazy Domains", url: "https://www.crazydomains.co.nz/help/article/manage-dns-records-in-account-manager", steps: ["In Account Manager, find your domain, click Manage and open DNS Settings.", "Click Add Record, choose CAA and click Add.", "Leave Sub Domain empty. Tag: issue. Flag: 0. Then enter the certificate company's hostname.", "Click Update."] },
      { name: "Shopify", url: "https://help.shopify.com/en/manual/domains/managing-domains/secure-connections", steps: ["Shopify says your store doesn't need CAA records.", "If you add them anyway, include all of these: letsencrypt.org, ssl.com, and pki.goog; cansignhttpexchanges=yes"] },
    ],
  },
};
