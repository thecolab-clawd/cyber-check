# What we may check, and why

Researched 22 December 2026, and extended the same day for version 2, which also reads the homepage itself. **This is not legal advice, and no lawyer has reviewed it.** Get a New Zealand technology or criminal lawyer to confirm it before a full public launch.

## Short version

- **In:** public DNS lookups, and opening a homepage over `https` and `http` the way a browser would. We read the status, the headers and up to 512 KB of the page's HTML.
- **New in version 2:** we work out what software a site uses from that same page, its headers and public DNS, and compare any version it shows with public release lists. We also check cookie settings and `http` content on `https` pages. None of this asks the website for another page.
- **Out:** port scans, logins, password guessing, guessing paths such as `/admin` or `/.git`, opening version files such as `readme.html`, sending test payloads, fuzzing, and anything that could slow a site down.
- The "in" list looks low risk under New Zealand law. **That is our reading, not settled law.** We found no New Zealand court decision on whether visiting a public website, or port scanning one, is authorised.
- The bigger new risk is **what we say**, not what we read. A wrong or careless statement about someone's site could cause harm. [What we show](what-we-show.md) sets the limits.

## Crimes Act 1961

**Access is defined very broadly.** Under s 248 it includes to "instruct, communicate with, store data in, receive data from, or otherwise make use of any of the resources of the computer system" ([Dixon v R [2015] NZSC 147](https://www.courtsofnz.govt.nz/assets/cases/2015/2015-NZSC-147.pdf), para 9). Even an ordinary homepage visit is "access", so the question is whether it is authorised.

**Section 252, access without authorisation (up to 2 years).** It needs intentional access without authorisation, while knowing that or being reckless about it. Section 252(2) says a person who is authorised doesn't commit this offence just by having a different purpose. That helps a checker only if the visit was authorised to begin with. Text as reproduced in a [2016 University of Otago dissertation](https://www.otago.ac.nz/__data/assets/pdf_file/0024/332286/debugging-computer-crime-a-13-year-analysis-of-the-crimes-involving-computers-provisions-of-the-crimes-act-1961-638159.pdf).

**Our reading:** someone who publishes a homepage is inviting ordinary visits. Views on the 2019 Budget incident are the closest New Zealand material we found:

- Police concluded the way Treasury's information was obtained, by searching its public website, was ["not unlawful"](https://www.scoop.co.nz/stories/PO1905/S00448/budget-leak-no-treasury-hack-say-police.htm). That is a police view, not a ruling.
- Lawyer Rick Shera argued that [using a site's own search isn't unauthorised access](https://nzherald.co.nz/business/budget-2019-leak-did-the-nats-break-the-crimes-act-lawyers-verdict/BMKJSNWJNLFDHTDOLQHGQJHCOI).
- Professor Andrew Geddis [read the police view](https://www.rnz.co.nz/news/politics/390846/budget-breach-didn-t-break-the-law-treasury) as meaning searches of a public site were implicitly authorised.
- **The opposing view:** Professor Kris Gledhill says the test is [whether there was authority, not whether the security was good](https://thespinoff.co.nz/politics/12-06-2019/why-the-treasury-non-hack-may-still-have-been-illegal). This is the main reason we don't guess paths or test for holes.

**Reading the HTML as well as the headers.** We think this changes little. "Access" already covers receiving any data, and the server sends the page in reply to the same ordinary request. What matters is that we don't ask for anything a homepage visitor wouldn't get. This is our inference, and we found no case on it.

**Section 249, access for a dishonest purpose.** It turns on dishonesty or deception. The checker says who it is in every request.

**Section 250, damage or interference.** It includes denying service to authorised users. We make a few requests per check and limit repeats.

**Sections 253 and 254, software for committing offences.** The 2025 changes [repealed s 251 and added two offences](https://bills.parliament.nz/download/Paper/877bcd94-77e7-4dc5-a141-08ddc9713860): designing software for committing certain crimes, and dealing in or possessing software "or other information" for committing crime. Most of the changes [started on 1 October 2025](https://insight.thomsonreuters.co.nz/legal/posts/new-zealand-joins-budapest-convention-on-cybercrime).

- As the Bill was introduced, one limb of s 254 covered a person who [knows that the "sole or main use"](https://nzccl.org.nz/submission-budapest-convention/) of the software or information is to commit an offence. Another covered possession [with intent to use it to commit an offence](https://www.lawsociety.org.nz/assets/Law-Reform-Submissions/Budapest-Convention-and-Related-Matters.pdf) (para 5.3). We couldn't open the Act to see the final words.
- **Our reading:** a tool that reads public settings and explains how to fix them has a different main use. Exploit code, attack steps, or a searchable list of sites running old software would weaken that argument. We have none of them.

**Section 66, helping someone else's offence.** The Supreme Court says the Crown must prove the helper [in fact intended to assist and knew the essential facts](https://courtsofnz.govt.nz/assets/cases/2014/2014-NZSC-153.pdf) of the offence (*Ahsin v R* [2014] NZSC 153, para 83). Publishing general fix advice is a long way from that. Someone could still lie on the tick box and use a result to pick a target. We reduce that risk by checking one address at a time, limiting repeats and giving no attack details.

## Privacy Act 2020

- **It can apply even though we store nothing.** The Privacy Commissioner says ["Any time you seek out or obtain information, you are collecting it"](https://www.privacy.org.nz/assets/New-order/Resources-/Publications/Guidance-resources/AI-Guidance-Resources-/AI-and-the-Information-Privacy-Principles.pdf), and that IP addresses related to a person can be personal information. A sole trader's domain might be too. That last point is our inference.
- **Telling people (IPP 3):** the form links to a [privacy page](../public/privacy.html).
- **Information collected from someone else (IPP 3A, [in force since 1 May 2026](https://www.privacy.org.nz/resources-and-learning/a-z-topics/ipp3a/)):** there is an exception for publicly available information, which should cover public DNS and homepages. [IPP 2](https://www.privacy.org.nz/privacy-principles/2/), on collecting from someone other than the person, has a similar exception.
- **Personal details in a page's HTML:** a homepage can hold names, emails, phone numbers and photos of people. By the Commissioner's test above, reading the page probably collects them, even for a moment. [IPP 1](https://www.privacy.org.nz/privacy-principles/1/) says to collect only what is necessary. So the page stays in memory for that one check, only technical markers are picked out, and the rest is dropped. It isn't saved, logged or sent to anyone else.
- **Evidence must not leak them.** Evidence may quote a tag, header, file address or DNS record. It must never quote page text, an email address or a cookie's value.
- **Accuracy (IPP 8):** results can be about an identifiable sole trader, so each one shows its evidence and says when we couldn't confirm.
- **Keeping and reusing information (IPPs 9 and 10):** no saved domains, results or request logs, and no turning results into sales leads.
- **To do:** every organisation needs a privacy officer. The Colab should confirm who that is.

## Copyright in the page we read

- **Temporary copy:** a homepage is a copyright work, and reading it makes a copy. Section 43A of the Copyright Act 1994 allows a copy that is ["transient or incidental"](https://www.wipo.int/wipolex/en/text/449855), is an essential part of a technological process for receiving a non-infringing communication or enabling lawful use, and has no independent economic significance. That text is from a 2011 reprint.
- **Our reading:** holding a page in memory for a few seconds, then dropping it, fits well. Saving pages, or building a collection of them, would not.
- **Short quotes:** evidence shows 120 characters or less of technical markup, such as `<meta name="generator" ...>`. We think that is a fact about the page more than a copy of the work. A lawyer should confirm.

## Saying things about someone's site

**Defamation.** Saying a named organisation runs neglected software could hurt its reputation.

- A statement has to reach [at least one person other than the one it is about](https://defamationupdate.co.nz/legal-guide-publication/). An owner checking their own site may not count. A web developer or a stranger does. **Showing results only to the person who asked lowers this risk but doesn't remove it.**
- Truth is a defence, and a company [must prove financial loss or likely loss](https://sprintlaw.co.nz/business-law-library/legislation/nz/defamation-act-1992/) to win. A sole trader is a person, so don't count on that second rule.
- Qualified privilege can protect a message between people with a matching duty or interest in it, but messages [to the public at large usually aren't protected](https://lawsociety.org.nz/assets/Professional-practice-docs/Case-notes/November-2024/Bains-v-Singh-2024-NZCA-584.pdf?vid=4) (*Bains v Singh* [2024] NZCA 584, paras 21 to 23). That is a strong reason never to publish results.
- New Zealand law on linking to a defamatory page is [unsettled](https://defamationupdate.co.nz/legal-guide-publication/). Neutral link wording is safer. We link to notices about products, never about the site's owner.
- Software makers and web hosts have reputations too. "The maker has stopped supporting this version" needs a source.

**Fair Trading Act 1986.** Section 9 bars misleading conduct ["in trade"](https://www.wipo.int/wipolex/en/text/225894). The Act's meaning of "business" includes one run "whether for gain or reward or not" and services supplied "whether free of charge or not". **So being free doesn't put us outside it.** Whether this project is in trade is a question for a lawyer, and we act as if it is. (Text from a 2011 reprint.) The Commerce Commission's rule of thumb for claims is that [if you can't back it up, you must not say it](https://www.comcom.govt.nz/news-and-media/news-and-events/2018/if-you-cant-back-it-up-dont-say-it/). This also covers what we say about the checker itself.

**Careless advice (negligent misstatement).** A duty is more likely where the adviser knows what the advice is for, and knows it is likely to be [acted on without independent inquiry](https://www.courtsofnz.govt.nz/assets/cases/2016/2016-NZSC-95.pdf) (*Carter Holt Harvey v Minister of Education* [2016] NZSC 95, para 80). Someone could be harmed by a false "all fine", or by an upgrade that breaks their site.

**How the design lowers all three risks:**

- **Evidence.** We show exactly what we saw and when, so a reader can check it.
- **Careful wording.** "Your homepage shows version 1.2" is a fact we can support. "Your site is vulnerable" isn't. Debian, for example, [adds security fixes without moving to a new release](https://www.debian.org/security/faq), so an old number can belong to a patched copy.
- **Confidence.** Each finding says whether the site told us itself, or we worked it out from a pattern.
- **"We can't tell" is a real answer.** It never counts as a pass or a fault.
- **A prompt to check.** Advice says to ask the web person or host, and to back up first.
- **A way to correct us.** We need a contact link on every result, and should fix rules that prove wrong.

We found no New Zealand case about an automated website checker. A disclaimer may help, but we didn't find a source on how far one goes here.

## Contacting owners of failing sites

We don't. Internal Affairs says a message promoting something [is still spam without consent even if the thing is free](https://www.dia.govt.nz/Spam-Frequently-Asked-Questions). There is no "email this to the owner" button.

## NCSC guidance

- We found no NCSC NZ statement for or against third-party passive checks. Its [disclosure policy](https://www.ncsc.govt.nz/report/how-to-report-a-vulnerability/coordinated-vulnerability-disclosure-policy/) doesn't mention scanning and doesn't protect finders from legal action. **Worth asking NCSC directly.**
- **On sharing details:** its [guide for people who find a weakness](https://www.ncsc.govt.nz/protect-your-organisation/how-to-report-a-vulnerability/) says not to share the details with anyone else, to avoid going public to prompt a response, and to give the vendor time to act. We look for old versions, not new weaknesses, so it isn't written for us. We follow its spirit: nothing public, and nothing beyond what is needed for a fix.
- The government's Own Your Online recommends [SPF, DKIM and DMARC](https://www.ownyouronline.govt.nz/business/get-protected/guides/preventing-your-email-from-being-spoofed/), starting DMARC at "none" and tightening it, and [HTTPS across the whole site](https://www.ownyouronline.govt.nz/business/get-protected/guides/benefits-of-using-https-across-your-website). It doesn't mention HSTS, so we don't credit HSTS to it.
- **Precedent:** the UK NCSC runs a free [email check](https://checkcybersecurity.service.ncsc.gov.uk/email-security-check) that uses public information and asks for no proof of ownership. It does tell people to check their own organisation or one they work with, which is why our tick box says something similar.

## Should we ask for security.txt?

**No. Leave it out.** This small public file, at `/.well-known/security.txt`, tells people how to report a security problem.

- **For:** it is made to be read by strangers, and NCSC NZ [tells finders to look for it](https://www.ncsc.govt.nz/protect-your-organisation/how-to-report-a-vulnerability/). We think asking for it would be low risk.
- **Against:** it is a second address the visitor didn't enter, on a path we would be guessing. The standard says having or lacking the file [doesn't grant or deny permission for testing](https://www.rfc-editor.org/rfc/rfc9116.html) (section 5.5). It would also end our simplest promise: we only open the homepage.
- **Instead:** link to Own Your Online's [advice on security.txt](https://www.ownyouronline.govt.nz/business/get-protected/guides/getting-a-vulnerability-report) as an optional extra, and don't say whether the site has one. The same rule covers every other `/.well-known/` file, including the MTA-STS email policy file. We check only the DNS records for that.

## Using other people's data

| Source | Terms we read | What we do |
|---|---|---|
| [endoflife.date](https://raw.githubusercontent.com/endoflife-date/endoflife.date/master/LICENSE) | MIT, with no warranty | Name and link it. Keep its notice with any copy of the data in our code |
| [CISA's list of exploited flaws](https://www.cisa.gov/sites/default/files/licenses/kev/license.txt) | CC0. No use of the CISA logo or DHS seal, and no hint that they endorse us | Name it, no logo |
| [NCSC NZ and Own Your Online](https://www.ncsc.govt.nz/legal-privacy-and-copyright/) | Crown copyright, CC BY 4.0 unless marked otherwise. Logos, design and images aren't included | Title, date and link, with credit. No logos |
| [GitHub advisories](https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features) | CC BY 4.0. Linking back to the advisory counts as credit | Link to each one we use |

- We found no rule against linking on the NCSC page. We copy titles and dates, never the text.
- Old CERT NZ pages may have different terms, so check before copying from them.
- Any other source needs its terms read before it goes in.
- All sources are fetched on a schedule. **The address being checked is never sent to them.**

## Sites hosted overseas

- Being in New Zealand isn't a complete answer. UK and Australian computer offences can reach across borders.
- **UK:** the [Computer Misuse Act s 1](https://www.legislation.gov.uk/ukpga/1990/18/section/1) offence needs the person to know the access is unauthorised.
- **US:** in *hiQ v LinkedIn* a court found the federal hacking law [likely doesn't reach public web pages](https://www.eff.org/deeplinks/2022/04/scraping-public-websites-still-isnt-crime-court-appeals-declares). That was a preliminary ruling and isn't binding across the US.
- **Australia:** [Criminal Code s 478.1](https://www.legislation.gov.au/C2004A04868/2026-06-30/2026-06-30/text/original/epub/OEBPS/document_3/document_3.html) covers data behind an access control system.
- For an ordinary homepage visit these point to low risk. That is our inference. We didn't look at other countries.

## Provider terms

- **Cloudflare:** we found no clause that names scanning or probing other sites. The [self-serve terms](https://www.cloudflare.com/terms/) do bar technical abuse, automated querying of its services and running proxies. We return findings and short technical evidence, never the page, so we don't act as a proxy. **New terms start on [15 January 2027](https://www.cloudflare.com/terms-update/), so re-read them then.**
- **1.1.1.1:** Cloudflare says [security scanning services can use it](https://developers.cloudflare.com/1.1.1.1/infrastructure/network-operators/), and may limit scanning in rare cases.
- **.nz registry:** [IANA lists no RDAP service for .nz](https://www.iana.org/domains/root/db/nz.html), and the WHOIS records we saw had no expiry date. WHOIS can also show personal details. **We left registration checks out.**

## How this shaped the build

| Decision | Reason |
|---|---|
| DNS and the homepage only, through ordinary visits | Stays with what any visitor can see |
| Page read in memory, then dropped | Privacy and copyright |
| Says "a newer version is available", not "vulnerable" | It's what we can prove |
| No attack details or weakness numbers beside a site | Little help to an attacker, no loss to an owner |
| No security.txt request | Keeps the homepage-only promise |
| Tick box for ownership or permission | Discourages misuse. It isn't proof of permission |
| Honest user agent | No deception, and owners can block it |
| Opt-out list | After an objection, carrying on is harder to defend |
| Doesn't follow redirects to another organisation | Permission covers the address entered |
| Limits per visitor and per domain | Can't be used to pester a site |
| Nothing stored, no public results | Privacy, and no list of weak sites |
| No claim that a site is secure, or that this tool is "legal" | We can't support either |

## What we couldn't confirm

- **The current official wording of any Act.** legislation.govt.nz and NZLII block automated reading and we didn't try to get round it. The Crimes Act text comes from court judgments, a dissertation, submissions and law-firm articles. The Copyright and Fair Trading text comes from 2011 reprints. The Defamation Act points come from a law firm's summary and a court judgment.
- **Exactly how ss 253 and 254 read now**, including any protection for good-faith security work. One submission asked for that protection. We don't know if it was added.
- Whether a domain name counts as personal information in any New Zealand decision.
- Whether Cloudflare would object to this use. We found no statement on it.

## What a lawyer needs to check

1. Is reading a public homepage by machine, when someone other than the owner may have asked, authorised under s 252?
2. Do ss 253 and 254, as passed, leave a tool like this alone?
3. Is The Colab "in trade" here, and does the results wording meet the Fair Trading Act?
4. Are the results wording and terms of use enough for defamation and careless advice? What can a disclaimer do?
5. Does s 43A cover our temporary copy, and are the short evidence quotes fine?
6. Are the privacy page and tick box enough, given that we briefly read personal details in a page?

## Sources checked again on 22 December 2026

We reopened the links in this file. Two notes:

- **Couldn't reopen:** the University of Otago dissertation refused our request, so the s 252 wording above is unchecked this time.
- **Corrected:** the Thomson Reuters article doesn't give section numbers for the 2025 offences. We now cite the Minister's statement to Parliament and two submissions on the Bill.

Quotes were mostly read through tools that extract page text. Check them against the originals before relying on them.
