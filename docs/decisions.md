# Decisions

| Decision | Why |
|---|---|
| React, Tailwind, Radix and Motion for the site | Replaced v1's plain pages at the owner's request. Radix gives keyboard and screen-reader behaviour we don't have to write |
| three.js used directly, not React Three Fiber | The scan is a sequence of timed moves. Plain code is easier to skip, stop and test, and it's one less library |
| The 3D scene loads after the form works | Slow phones and browsers without WebGL still get everything, with a still picture instead |
| The scan waits for real results | It can only act out something the checker has reported. It's slowed down, and says so. If an answer takes more than 2.5 seconds, it says it's still waiting |
| The scan lasts about 15 seconds after a quick check, plus up to 2 for the site's own picture and logo. The example runs at the same pace | Long enough to follow, short enough that people stay for the answer. Moves are timed by the clock, not by frames, so a slow device draws fewer steps instead of taking longer. It's about half that when nothing moves |
| The example is made by running the real rules | It can't drift away from what the checker does |
| Three results only | "We don't know" is more useful than a guess |
| Email and domain checks use the main domain, website checks use the exact address entered | Email settings live on the main domain |
| `~all` passes in SPF | Own Your Online accepts both `~all` and `-all` |
| DMARC `p=none` is "fix soon" | It's the right first step, but it doesn't stop fakes |
| DNSSEC, CAA, CSP and `nosniff` are "nice to have" | Useful, but not where a small charity should start |
| An error page is never judged for headers | It may be a firewall page, not the real site |
| Certificate problems show as "couldn't confirm" | Workers can't say what is wrong with a certificate |
| Up to 512 KB of the homepage is read, then thrown away | Needed to recognise software and insecure links. Only short findings leave the rules, never page text |
| Software versions count only when the site shows them | Guessing from other files would mean opening more addresses |
| No CVE numbers or severity scores beside a site's software | It would read as "this site has this hole", which we haven't tested |
| Release data and notices are collected on a timer | The checked address never affects a request to anyone else |
| MTA-STS and TLS-RPT are "nice to have" | Extras for organisations that already have the basics |
| "To fix" and "nice to have" are always counted separately | Someone with only extras left shouldn't read that they have things to fix |
| The report shows cards for the first three things to do, then links to all the others | Three is a manageable start, but the list has to match the numbers above it. DNSSEC comes last of the nice-to-haves, because its own advice says it can wait |
| The to-do list ends with a small link to ask The Colab | People who get stuck need somewhere to go. It's plain text after the list, so it doesn't read as a sales pitch or a warning |
| The top three puts unsupported software ahead of other fixes with the same rating | It gets worse with time, and the rest doesn't |
| The kea flies to the place with the top fix. The lamps come on only if every check passed | A site with problems shouldn't get a celebration |
| Passed checks and software with nothing to do are folded away | The report is a list of things to do. Everything is one tap away |
| The fake letter's ending is worked out on the server from the full records | The page only gets shortened evidence, which could tell a different story from the finding |
| In preview, thecolab.ai has no per-domain limit | It's our own site, and the limit is there to protect other people's. The limit per visitor still applies |
| Pictures are fetched after every check has finished, from the requests left over | They can't slow down or change a result |
| Pictures are redrawn in the browser before they're shown | What reaches the page is pixels we drew, not a stranger's file |
| Logos drawn as SVG are used only if they contain nothing but plain shapes | An SVG can carry scripts and links. We refuse anything we don't recognise instead of trying to clean it |
| Screenshots use Cloudflare's one-shot screenshot call, not a browser we drive | Far less code, no session to leave open, and no way for our code to click anything |
| The screenshot may load files only from addresses named in the HTML we read, and only after checking they're public | A script can't send the browser somewhere else. Some pages will look plainer than they really do |
| Alerts are stored in D1, not KV | A link that works once, and limits that count properly, need a real database |
| Alert records are encrypted, with the key outside the database | A copy of the database alone gives away no email address or domain |
| Emails go through Cloudflare | No extra company sees the addresses |
| An email address at the domain, or a DNS record, proves control | Without it, anyone could watch another organisation for weak spots |
| A change is seen twice, six hours apart, before we email | Settings and lookups can glitch |
| New rules never set off an alert by themselves | That's our change, not theirs. A real change that lands in the same week can be missed |
| The same check stays quiet for 30 days after an alert, then speaks up if it's broken again | Some settings come and go. One reminder is enough |
| Only a fresh emailed link can renew alerts, and only once | Someone who has left could still have an old one |
| A change is marked as sent just before we email | A crash at that moment loses one alert instead of sending it twice |
| Links open a page with a button | Some mail systems open every link to scan it, which would confirm or cancel by accident |
| The sign-up form gives the same answer whoever has signed up | It can't be used to find out who has alerts |
| Any private address among a site's DNS answers stops the visit | Safer than picking the public one |

## Known limits

- **DNS can change between our check and the visit.** Workers can't pin a connection to an address we've already checked. In production the visit leaves from Cloudflare's network with `global_fetch_strictly_public` set, which is what keeps it away from private systems. In preview only The Colab's own site can be visited.
- **The rate limits are approximate.** Cloudflare counts them per location.
- **The same is true of the screenshot.** We check addresses before the browser opens, and it looks them up again itself. It runs on Cloudflare's network, not ours. Cloudflare doesn't document how its allow-list treats redirects or WebSockets, so test both after switching it on. The worst case is a picture of a page the visitor couldn't otherwise see, so don't host anything private where Cloudflare's browsers can reach it.
- **A mailbox isn't proof of authority.** Anyone with an address at a domain can sign it up, such as a student or a junior staff member. They would get a hint about where to look, not the details. They could run the free check anyway.
- **Our list of shared email providers can't be complete.** A small provider that's missing would let its customers sign up that provider's own domain, and nobody else's.
- **Losing or changing `ALERTS_SECRET` makes every sign-up unreadable.** There is no way back, so people would have to sign up again.
- Alerts run up to 20 checks an hour, about 3,000 sign-ups a week. More than that and checks get later, not lost.
- While alerts are switched off, the 30-day renewal deletion waits too. The two-month clean-up still runs.
- Email can fail for days. After eight failed tries, a day apart, we delete the sign-up.
- Header checks look at the homepage only. Of the settings a page can add for itself, only a content policy in a meta tag is read.
- SPF records with several lookups that find nothing can fail at some mail systems. We don't count those.
- If release data is more than 14 days old, nothing is called current. A copy from the day of release is built in as a fallback.
- Plugin versions can't be compared, because we have no trusted release data for them.
