# Where the advice comes from

Every page below was opened on 22 December 2026. Most were read through a tool that summarises the page, and nobody has followed the steps in a real account. **A person should click through each set of steps before `ADVICE_REVIEWED` is set to true.** Menu names change often.

## Provider help pages used in the steps

| Page | What it confirmed |
|---|---|
| [Google: SPF](https://knowledge.workspace.google.com/admin/security/set-up-spf) | `v=spf1 include:_spf.google.com ~all`, added at the domain host. Up to 48 hours |
| [Google: DKIM](https://knowledge.workspace.google.com/admin/security/set-up-dkim) | Apps, Google Workspace, Gmail, Authenticate email. 2048-bit where possible. Up to 48 hours |
| [Google: DMARC](https://knowledge.workspace.google.com/admin/security/set-up-dmarc) | Wait 48 hours after SPF and DKIM, start at none, use a group or mailbox for reports |
| [Google: MTA-STS and TLS reporting](https://knowledge.workspace.google.com/admin/gmail/advanced/turn-on-mta-sts-and-tls-reporting) | Both record formats, the id rules, TLS reporting first. Up to 24 hours |
| [Microsoft: SPF](https://learn.microsoft.com/en-us/defender-office-365/email-authentication-spf-configure) | `include:spf.protection.outlook.com -all`, `-all` recommended, use subdomains for bulk senders, don't swap Microsoft's entry for IP addresses |
| [Microsoft: DKIM](https://learn.microsoft.com/en-us/defender-office-365/email-authentication-dkim-configure) | Defender portal steps, two CNAME records, the PowerShell command for 2048-bit keys, four-day wait, second rotation needed |
| [Microsoft: DMARC](https://learn.microsoft.com/en-us/defender-office-365/email-authentication-dmarc-configure) | none, then quarantine, then reject. `p=reject` for domains that send no email |
| [Microsoft: MTA-STS](https://learn.microsoft.com/en-us/exchange/security-and-compliance/enhance-mail-flow-using-strict-transport-security) | Microsoft doesn't host the policy file. Its mx line, testing then enforce, change the id |
| [Cloudflare: add a DNS record](https://developers.cloudflare.com/dns/manage-dns-records/how-to/create-dns-records/) | General steps for any record type |
| [Cloudflare: Always Use HTTPS](https://developers.cloudflare.com/ssl/edge-certificates/additional-options/always-use-https/) | Where the switch is, and the redirect loop warning |
| [Cloudflare: HSTS](https://developers.cloudflare.com/ssl/edge-certificates/additional-options/http-strict-transport-security/) | Steps, warnings, Max Age of 1 to 12 months, the No-Sniff switch |
| [Cloudflare: Automatic HTTPS Rewrites](https://developers.cloudflare.com/ssl/edge-certificates/additional-options/automatic-https-rewrites/) | Where the switch is, and what it misses |
| [Cloudflare: DNSSEC](https://developers.cloudflare.com/dns/dnssec/) | Turning it on and off, Algorithm 13, moving DNS |
| [Cloudflare: CAA](https://developers.cloudflare.com/ssl/edge-certificates/caa-records/) | Steps, and that it adds the records its own certificates need |
| [Squarespace: SSL](https://support.squarespace.com/hc/en-us/articles/205815898) | Secure and HSTS Secure. Up to 48 hours |
| [Squarespace: email DNS records](https://support.squarespace.com/hc/en-us/articles/31120985010957-Add-DNS-records-for-email) | Custom Records, and the Email Security preset |
| [Squarespace: DNSSEC](https://support.squarespace.com/hc/en-us/articles/31094668921229-DNSSEC-for-Squarespace-domains) | The switch and its limits |
| [Squarespace: CAA](https://support.squarespace.com/hc/en-us/articles/31109217782541-DNS-records-for-security) | Steps and data format |
| [Wix: TXT records](https://support.wix.com/en/article/adding-or-updating-txt-records-in-your-wix-account) | Steps, and that "pointed" domains use the domain host instead |
| [Wix: SSL troubleshooting](https://support.wix.com/en/article/troubleshooting-your-ssl-certificate) | DNSSEC should be off for domains bought elsewhere |
| [Wix: CAA](https://support.wix.com/en/article/request-supporting-caa-records) | CAA isn't supported |
| [Shopify: secure connections](https://help.shopify.com/en/manual/domains/managing-domains/secure-connections) | Automatic https redirect, the CAA names, outside files need https |
| [Shopify: sender email](https://help.shopify.com/en/manual/intro-to-shopify/initial-setup/setup-your-email) | CNAME records cover SPF and DKIM. Not available to every store |
| [WordPress: updating](https://wordpress.org/documentation/article/updating-wordpress/) | Back up, check plugins, Dashboard, Updates |
| [WordPress: automatic updates](https://wordpress.org/documentation/article/plugins-themes-auto-updates/) | Where the plugin and theme switches are |
| [WordPress: updating PHP](https://wordpress.org/support/update-php/) | Before, during and after the change |
| [WordPress: switching to HTTPS](https://make.wordpress.org/core/2021/02/22/improved-https-detection-and-migration-in-wordpress-5-7/) | The Site Health button and when it won't work |
| [1st Domains: DNS records](https://faq.1stdomains.nz/content/2/8/en/how-do-i-configure-custom-dns-zone-records-for-my-domain-name.html) | Steps for TXT. CAA isn't mentioned |
| [1st Domains: SPF](https://faq.1stdomains.nz/content/3/111/en/what-is-1st-domains-spf-record.html) | Its SPF record and the one-record rule |
| [1st Domains: turn on DNSSEC](https://faq.1stdomains.nz/content/2/51/en/how-do-i-enable-dnssec-ds-records.html) | Steps. Only with another DNS provider |
| [1st Domains: change DNSSEC](https://faq.1stdomains.nz/content/2/50/en/how-do-i-update-or-disable-dnssec.html) | Updating and disabling. Up to 48 hours |
| [SiteHost: DNS records](https://kb.sitehost.nz/dns/dns-records) | Steps, up to 72 hours. CAA isn't mentioned |
| [SiteHost: SSL](https://kb.sitehost.nz/cloud-containers/containers/ssl) | Enabling SSL and the special redirect rules |
| [SiteHost: DNSSEC](https://kb.sitehost.nz/domains/transferring/dnssec-issues) | Not supported |
| [Crazy Domains: DNS records](https://www.crazydomains.co.nz/help/article/manage-dns-records-in-account-manager) | Steps for TXT and CAA, 4 to 72 hours |

## Background reading

| Page | What it confirmed |
|---|---|
| [Own Your Online: email spoofing](https://www.ownyouronline.govt.nz/business/get-protected/guides/preventing-your-email-from-being-spoofed/) | SPF, DKIM and DMARC, starting gently |
| [Own Your Online: HTTPS](https://www.ownyouronline.govt.nz/business/get-protected/guides/benefits-of-using-https-across-your-website) | Permanent redirect, and https for scripts and images |
| [RFC 8461](https://www.rfc-editor.org/rfc/rfc8461.txt) and [RFC 8460](https://www.rfc-editor.org/rfc/rfc8460.txt) | Record formats. More than one valid-looking record means none counts |
| [W3C: Upgrade Insecure Requests](https://www.w3.org/TR/upgrade-insecure-requests/) | Covers scripts, images, frames and forms, but not links to other sites. Does nothing in a report-only header |
| [MDN: upgrade-insecure-requests](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/upgrade-insecure-requests) | Also works from a meta tag |
| [MDN: mixed content](https://developer.mozilla.org/en-US/docs/Web/Security/Mixed_content) | What browsers block or upgrade, and the exception for your own computer |
| [MDN: Set-Cookie](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie) | What Secure and HttpOnly do |
| [MDN: CSP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP) | Report-only testing and `frame-ancestors` |

## Opened but not used in the advice

[1st Domains: DNSSEC support](https://faq.1stdomains.nz/content/1/20/en/does-1st-domains-support-dnssec.html), [SiteHost: DMARC](https://kb.sitehost.nz/dns/dmarc-domain-based-message-authentication-reporting-and-conformance), [Wix: SPF](https://support.wix.com/en/article/adding-or-updating-spf-records-in-your-wix-account), [Wix: HTTPS](https://support.wix.com/en/article/about-ssl-and-https), [Wix: DNSSEC](https://support.wix.com/en/article/activating-dnssec-for-a-wix-domain), [WordPress: HTTPS](https://developer.wordpress.org/advanced-administration/security/https/) and [Gmail: message checks](https://support.google.com/mail/answer/180707?hl=en).

## Couldn't confirm

- **Freeparking:** its help page refused our request (403) and we didn't try to get round it, so there are no Freeparking steps.
- **CAA at 1st Domains and SiteHost:** their pages don't mention it.
- **DNSSEC at Crazy Domains:** we found no help page with steps.
- **HTTPS redirects on Wix:** its page says HTTPS is always on, but not whether http visitors are redirected.
- The stories, and how likely we say things are, are our own judgement. They aren't from a source.
