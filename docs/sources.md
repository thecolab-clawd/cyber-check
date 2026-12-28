# Where version data and security articles come from

Checked 22 December 2026 by opening each address below. A copy ships with the code in `src/data/snapshot.json`, so reports still work when a source is down.

**The checked domain is never part of a request.** Every address is fixed in `src/feeds/sources.ts`. We keep titles, dates, links and version numbers, never article text.

## Sources we use

| Source | What we take | Terms | Limits and notes |
|---|---|---|---|
| [endoflife.date](https://endoflife.date/) API v1, one request for each of 16 products | Release lines, latest version, end of support | [Repository](https://github.com/endoflife-date/endoflife.date) is MIT. robots.txt allows everything | Volunteer-run. We found no published request limit |
| [NCSC NZ alerts](https://www.ncsc.govt.nz/alerts/) | Title, date and link of the newest 12 | [CC BY 4.0](https://www.ncsc.govt.nz/legal-privacy-and-copyright/), so credit NCSC. No logos | We found no feed, so we read the list page. A redesign would break it. There is no robots.txt (404) |
| [CISA known exploited list](https://www.cisa.gov/known-exploited-vulnerabilities-catalog) JSON | Entries for products we detect, matched exactly | [CC0](https://www.cisa.gov/sites/default/files/licenses/kev/license.txt). No CISA logo or hint of endorsement | About 2 MB |
| [WordPress.org security news](https://wordpress.org/news/category/security/feed/) | Security releases | No feed terms found. robots.txt allows it | 10 newest posts |
| [Drupal core advisories](https://www.drupal.org/security) | Title, link, fixed versions | No feed terms found. robots.txt allows it | The feed address currently redirects to `classic.drupal.org` with a temporary (302) redirect, so we read that directly. **Check this if it starts failing** |
| [Joomla security centre](https://developer.joomla.org/security-centre.html) feed | Title, link, fixed versions | No feed terms found. robots.txt allows it | 25 newest |
| [PHP.net releases](https://www.php.net/releases/) JSON | PHP 8 releases tagged "security" | No feed terms found. robots.txt allows it | We write the title, as the source has none |
| [GitHub Advisory Database](https://github.com/advisories), two requests | Reviewed advisories for jQuery, jQuery UI, Bootstrap, Vue, React, Angular, Silverstripe, WooCommerce, Next.js, Nuxt and Ghost | [CC BY 4.0](https://github.com/github/advisory-database#license) | 60 requests an hour for each address without a login. Cloudflare Workers share addresses, so this may sometimes fail |

## Refresh

- Data counts as stale six hours after the last attempt. One refresh is 24 requests, five at a time, 8 seconds each and 25 seconds in all.
- Redirects are not followed. Each response has a size limit.
- A source that fails keeps its older data, marked `ok: false` with its old date. An unreadable page counts as a failure, not as "no news".
- Run it on a schedule, not inside a visitor's check. The two together would pass the free plan's 50 requests.
- Reading the CISA and GitHub files took about 30 ms of processor time on our machine. The free plan may not allow that much, so test it before going live.
- Update the shipped copy with `node scripts/refresh-snapshot.mjs` (Node 22.18 or later).

## Known gaps

- **No version data** for WooCommerce, Elementor, IIS, Ghost, ASP.NET or LiteSpeed. endoflife.date has no page under those names. Its .NET Framework page isn't used, because the ASP.NET version a site shows isn't the .NET Framework version.
- **AngularJS 1.x** is a separate endoflife.date product and isn't included.
- **Silverstripe:** GitHub lists module versions, which don't match the Silverstripe version, so we never say a fix is newer than yours.
- **WordPress:** endoflife.date marks older lines as supported, but [WordPress.org](https://wordpress.org/download/releases/) says only the newest line is actively maintained.
- "A newer version has the fix" compares release numbers. It doesn't mean the site is affected.

## Sources we rejected

| Source | Why |
|---|---|
| api.wordpress.org version check | Its robots.txt disallows everything |
| Silverstripe security releases feed | Returned a bot-protection page. We didn't try to get round it. GitHub covers it |
| CISA advisories feed | 3 MB, and nearly all about industrial equipment |
| Drupal contributed module advisories | We don't detect modules, so they would alarm people for no reason |
| nginx and Apache advisory pages | nginx's page has no dates, and both would be more web pages to scrape. endoflife.date, CISA and NCSC cover the main points |
| Own Your Online, CERT NZ | Own Your Online has no feed we could find. The CERT NZ feed address now leads to a missing page on the NCSC site |
| Exploit databases | Never |
