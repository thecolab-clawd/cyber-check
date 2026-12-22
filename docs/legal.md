# What we may check, and why

Researched 22 December 2026. **This is not legal advice, and no lawyer has reviewed it.** Get a New Zealand technology or criminal lawyer to confirm it before a full public launch.

## Short version

- **In:** public DNS lookups, and opening a homepage over `https` and `http` the way a browser would, reading only the status and headers.
- **Out:** port scans, logins, password guessing, guessing paths such as `/admin` or `/.git`, sending test payloads, fuzzing, and anything that could slow a site down.
- The "in" list looks low risk under New Zealand law. **That is our reading, not settled law.** We found no New Zealand court decision on whether visiting a public website, or port scanning one, is authorised.

## Crimes Act 1961

**Access is defined very broadly.** Under s 248 it includes to "instruct, communicate with, store data in, receive data from, or otherwise make use of any of the resources of the computer system" ([Dixon v R [2015] NZSC 147](https://www.courtsofnz.govt.nz/assets/cases/2015/2015-NZSC-147.pdf), para 9). Even an ordinary homepage visit is "access", so the question is whether it is authorised.

**Section 252, access without authorisation (up to 2 years).** It needs intentional access without authorisation, while knowing that or being reckless about it. Section 252(2) says a person who is authorised doesn't commit this offence just by having a different purpose. That helps a checker only if the visit was authorised to begin with. Text as reproduced in a [2016 University of Otago dissertation](https://www.otago.ac.nz/__data/assets/pdf_file/0024/332286/debugging-computer-crime-a-13-year-analysis-of-the-crimes-involving-computers-provisions-of-the-crimes-act-1961-638159.pdf).

**Our reading:** someone who publishes a homepage is inviting ordinary visits. Views on the 2019 Budget incident are the closest New Zealand material we found:

- Police concluded the way Treasury's information was obtained, by searching its public website, was ["not unlawful"](https://www.scoop.co.nz/stories/PO1905/S00448/budget-leak-no-treasury-hack-say-police.htm). That is a police view, not a ruling.
- Lawyer Rick Shera argued that [using a site's own search isn't unauthorised access](https://nzherald.co.nz/business/budget-2019-leak-did-the-nats-break-the-crimes-act-lawyers-verdict/BMKJSNWJNLFDHTDOLQHGQJHCOI).
- Professor Andrew Geddis [read the police view](https://www.rnz.co.nz/news/politics/390846/budget-breach-didn-t-break-the-law-treasury) as meaning searches of a public site were implicitly authorised.
- **The opposing view:** Professor Kris Gledhill says the test is [whether there was authority, not whether the security was good](https://thespinoff.co.nz/politics/12-06-2019/why-the-treasury-non-hack-may-still-have-been-illegal). This is the main reason we don't guess paths or test for holes.

**Section 249, access for a dishonest purpose.** It turns on dishonesty or deception. The checker says who it is in every request.

**Section 250, damage or interference.** It includes denying service to authorised users. We make a few requests per check and limit repeats.

**Sections 253 and 254, software for committing offences.** These replaced s 251 through [2025 changes](https://insight.thomsonreuters.co.nz/legal/posts/new-zealand-joins-budapest-convention-on-cybercrime). A tool that reads public settings isn't built for an offence. Adding scanning or exploit features would change that.

## Privacy Act 2020

- **It can apply even though we store nothing.** The Privacy Commissioner says ["Any time you seek out or obtain information, you are collecting it"](https://www.privacy.org.nz/assets/New-order/Resources-/Publications/Guidance-resources/AI-Guidance-Resources-/AI-and-the-Information-Privacy-Principles.pdf), and that IP addresses related to a person can be personal information. A sole trader's domain might be too. That last point is our inference.
- **Telling people (IPP 3):** the form links to a [privacy page](../public/privacy.html).
- **Information collected from someone else (IPP 3A, [in force since 1 May 2026](https://www.privacy.org.nz/resources-and-learning/a-z-topics/ipp3a/)):** there is an exception for publicly available information, which should cover public DNS and homepage headers. [IPP 2](https://www.privacy.org.nz/privacy-principles/2/), on collecting from someone other than the person, has a similar exception.
- **Accuracy (IPP 8):** results can be about an identifiable sole trader, so each one shows its evidence and says when we couldn't confirm.
- **Keeping and reusing information (IPPs 9 and 10):** no saved domains, results or request logs, and no turning results into sales leads.
- **To do:** every organisation needs a privacy officer. The Colab should confirm who that is.

## Contacting owners of failing sites

We don't. Internal Affairs says a message promoting something [is still spam without consent even if the thing is free](https://www.dia.govt.nz/Spam-Frequently-Asked-Questions). There is no "email this to the owner" button.

## NCSC guidance

- We found no NCSC NZ statement for or against third-party passive checks. Its [disclosure policy](https://www.ncsc.govt.nz/report/how-to-report-a-vulnerability/coordinated-vulnerability-disclosure-policy/) doesn't mention scanning and doesn't protect finders from legal action. **Worth asking NCSC directly.**
- The government's Own Your Online recommends [SPF, DKIM and DMARC](https://www.ownyouronline.govt.nz/business/get-protected/guides/preventing-your-email-from-being-spoofed/), starting DMARC at "none" and tightening it, and [HTTPS across the whole site](https://www.ownyouronline.govt.nz/business/get-protected/guides/benefits-of-using-https-across-your-website). It doesn't mention HSTS, so we don't credit HSTS to it.
- **Precedent:** the UK NCSC runs a free [email check](https://checkcybersecurity.service.ncsc.gov.uk/email-security-check) that uses public information and asks for no proof of ownership. It does tell people to check their own organisation or one they work with, which is why our tick box says something similar.

## Sites hosted overseas

- Being in New Zealand isn't a complete answer. UK and Australian computer offences can reach across borders.
- **UK:** the [Computer Misuse Act s 1](https://www.legislation.gov.uk/ukpga/1990/18/section/1) offence needs the person to know the access is unauthorised.
- **US:** in *hiQ v LinkedIn* a court found the federal hacking law [likely doesn't reach public web pages](https://www.eff.org/deeplinks/2022/04/scraping-public-websites-still-isnt-crime-court-appeals-declares). That was a preliminary ruling and isn't binding across the US.
- **Australia:** [Criminal Code s 478.1](https://www.legislation.gov.au/C2004A04868/2026-06-30/2026-06-30/text/original/epub/OEBPS/document_3/document_3.html) covers data behind an access control system.
- For an ordinary homepage visit these point to low risk. That is our inference. We didn't look at other countries.

## Provider terms

- **Cloudflare:** we found no clause that names scanning or probing other sites. The [self-serve terms](https://www.cloudflare.com/terms/) do bar technical abuse, automated querying of its services and running proxies. We return findings only, never page content. **New terms start on [15 January 2027](https://www.cloudflare.com/terms-update/), so re-read them then.**
- **1.1.1.1:** Cloudflare says [security scanning services can use it](https://developers.cloudflare.com/1.1.1.1/infrastructure/network-operators/), and may limit heavy use.
- **.nz registry:** [IANA lists no RDAP service for .nz](https://www.iana.org/domains/root/db/nz.html), and the WHOIS records we saw had no expiry date. WHOIS can also show personal details. **We left registration checks out.**

## How this shaped the build

| Decision | Reason |
|---|---|
| DNS and homepage headers only | Stays with what any visitor can see |
| Tick box for ownership or permission | Discourages misuse. It isn't proof of permission |
| Honest user agent | No deception, and owners can block it |
| Opt-out list | After an objection, carrying on is harder to defend |
| Doesn't follow redirects to another organisation | Permission covers the address entered |
| Limits per visitor and per domain | Can't be used to pester a site |
| Nothing stored, no public results | Privacy, and no list of weak sites |
| No claim that a site is secure, or that this tool is "legal" | We can't support either |

## What we couldn't confirm

- **The current official wording of ss 248 to 254.** legislation.govt.nz blocks automated reading and we didn't try to get round it. The text above comes from a Supreme Court judgment, a dissertation and law-firm articles. Someone should check it against the Act.
- Exactly how the 2025 changes read, including any protection for good-faith security work.
- Whether a domain name counts as personal information in any New Zealand decision.
- Whether Cloudflare would object to this use. We found no statement on it.

Quotes were mostly read through tools that extract page text. Check them against the originals before relying on them.
