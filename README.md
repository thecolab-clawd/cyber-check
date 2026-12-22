# Free Cyber Check

A free cyber check for anyone, made with New Zealand charities and small businesses in mind. Enter a website address, watch a small 3D building get checked, and get a plain-English list of what to fix first.

A [For Good](https://thecolab.ai/for-good/) project by The Colab.

**Status:** first working version, not live yet. The fix advice still needs a person to review it.

## Principles

- **Public information only.** DNS lookups and an ordinary visit to the homepage. We read up to 512 KB of the page, then throw it away. No logins, port scans, path guessing or vulnerability testing. See [what we may check, and why](docs/legal.md).
- **Fixed rules.** Code decides every result, not AI.
- **Honest results.** Each check returns pass, fix or couldn't confirm. A failed lookup is never a pass or a fix. We never tell anyone they are "secure".
- **Free.** Every result and every fix instruction.

If you think you've been hacked, contact [NCSC NZ](https://www.ncsc.govt.nz/).

## What it checks

- **Email:** SPF, DMARC, DKIM, MX, MTA-STS and TLS-RPT records
- **Website:** HTTPS, redirects, HSTS, framing, file types, content policy, cookies and insecure content
- **Domain:** DNSSEC and CAA
- **Software:** the website system, plugins, code libraries, language, server and hosting, but only what the homepage, its headers or public DNS show. If a version is visible, it's compared with release and support dates from endoflife.date.
- **Recent notices:** NCSC NZ alerts, and makers' security notices about the software found. See [sources](docs/sources.md).
- **Ten questions** about the things nobody can see from outside. Answers never leave the browser.

[What we show, and what we don't](docs/what-we-show.md) explains the limits on software results.

## Run it

Needs Node 22.18 or later.

```sh
npm install
npm test
npm run dev     # builds the site, then http://127.0.0.1:8787 in preview mode
npm run dev:web # quicker reloads while working on the site. Needs npm run dev as well.
```

**Preview mode** is the default. DNS checks work for any domain, but website visits are limited to the short list in `src/config.ts`, because they would come from your own computer. Only `MODE=production` lifts that.

**Never point a tunnel straight at `wrangler dev`.** It also serves debugging pages. Run `npm run preview-proxy` and point a **Cloudflare** Tunnel at port 8788. Other tunnels won't set the visitor address the rate limit relies on.

`npm run dev` switches off wrangler's request traces, which would otherwise save looked-up domains to disk. The local rate limiter also writes addresses down, so `scripts/dev.sh` keeps its files in memory (`/dev/shm`) and deletes them when it stops. Without `/dev/shm`, such as on a Mac, it asks you to set `STATE_ON_DISK=yes`.

## Where things are

| Path | What |
|---|---|
| `src/checks/` | The rules, plus the fix advice (`advice.ts`) and explanations (`explain.ts`) |
| `src/software/` | Recognising software and comparing versions |
| `src/feeds/` | Collecting release data and security notices, on a timer |
| `src/net/` | Address checks, DNS lookups and website visits |
| `web/` | The site: React, Tailwind, Radix, Motion and three.js |
| `web/src/scene.ts` | The 3D building |
| `web/src/lib/director.ts` | Turns real results into the scan animation |
| `scripts/make-example.ts` | Makes the example report by running the real rules on a made-up site |
| `docs/` | [Legal](docs/legal.md), [decisions](docs/decisions.md), [going live](docs/deploy.md), [sources](docs/sources.md) |

[MIT licence](LICENSE), for now. The Inter and Playfair Display fonts are under the SIL Open Font License. The Colab's name and logo aren't covered by the licence. NCSC NZ and GitHub notice titles are used under CC BY 4.0.
