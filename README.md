# Free Cyber Check

A free cyber check for anyone, made with New Zealand charities and small businesses in mind. Enter a website address and get a plain-English list of what to fix first.

A [For Good](https://thecolab.ai/for-good/) project by The Colab.

**Status:** first working version, not live yet. The fix advice still needs a person to review it.

## Principles

- **Public information only.** DNS lookups and an ordinary homepage visit. No logins, port scans, path guessing or vulnerability testing. See [what we may check, and why](docs/legal.md).
- **Fixed rules.** Code decides every result, not AI.
- **Honest results.** Each check returns pass, fix or couldn't confirm. A failed lookup is never a pass or a fix. We never tell anyone they are "secure".
- **Free.** Every result and every fix instruction.

If you think you've been hacked, contact [NCSC NZ](https://www.ncsc.govt.nz/).

## Run it

Needs Node 22 or later.

```sh
npm install
npm test
npm run dev     # http://127.0.0.1:8787, in preview mode
```

**Preview mode** is the default. DNS checks work for any domain, but website visits are limited to the short list in `src/config.ts`, because they would come from your own computer. Only `MODE=production` lifts that.

**Never point a tunnel straight at `wrangler dev`.** It also serves debugging pages. Run `npm run preview-proxy` and point a **Cloudflare** Tunnel at port 8788. Other tunnels won't set the visitor address the rate limit relies on.

`npm run dev` switches off wrangler's request traces, which would otherwise save looked-up domains to disk. The local rate limiter still keeps some in `.wrangler/`, so delete that folder when you finish.

## Where things are

| Path | What |
|---|---|
| `src/checks/` | The rules, and the fix advice in `advice.ts` |
| `src/net/` | Address checks, DNS lookups and website visits |
| `public/` | The website |
| `docs/` | [Legal](docs/legal.md), [decisions](docs/decisions.md), [going live](docs/deploy.md), [screenshots](docs/screenshots) |

[MIT licence](LICENSE), for now. The Inter and Playfair Display fonts are under the SIL Open Font License. The Colab's name and logo aren't covered by the licence.
