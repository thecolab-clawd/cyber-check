# Decisions

| Decision | Why |
|---|---|
| Plain TypeScript and no front-end framework | Little to maintain, quick on a phone |
| Three results only | "We don't know" is more useful than a guess |
| Email and domain checks use the main domain, website checks use the exact address entered | Email settings live on the main domain |
| `~all` passes in SPF | Own Your Online accepts both `~all` and `-all` |
| DMARC `p=none` is "fix soon" | It's the right first step, but it doesn't stop fakes |
| DNSSEC, CAA, CSP and `nosniff` are "nice to have" | Useful, but not where a small charity should start |
| An error page is never judged for headers | It may be a firewall page, not the real site |
| Certificate problems show as "couldn't confirm" | Workers can't say what is wrong with a certificate |
| Page content is never read | Less data, and the tool can't act as a proxy |
| Any private address among a site's DNS answers stops the visit | Safer than picking the public one |

## Known limits

- **DNS can change between our check and the visit.** Workers can't pin a connection to an address we've already checked. In production the visit leaves from Cloudflare's network with `global_fetch_strictly_public` set, which is what keeps it away from private systems. In preview only The Colab's own site can be visited.
- **The rate limits are approximate.** Cloudflare counts them per location.
- Header checks look at the homepage only. Settings added by the page itself aren't seen.
- PHP support dates are fixed in the rules. 8.2 loses support on 31 December 2026, so update `PHP_LAST_UNSUPPORTED` after that.
