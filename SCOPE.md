# Scope

## Checks

| Area | What we check |
|---|---|
| Email | SPF, DMARC, MX, MTA-STS, TLS-RPT, and DKIM under ten common names (otherwise `couldn't confirm`) |
| Website | HTTPS answers, HTTP goes to HTTPS, HSTS, framing protection, `nosniff`, content security policy, cookie flags and insecure content |
| Software | What the homepage, its headers and public DNS show, compared with release data when a version is visible |
| Domain | DNSSEC and CAA |
| Alerts (optional) | The same checks about once a week, for people who prove they look after the domain |
| Ten questions | Two-step login, backups, restore tests, updates, old accounts, admin access, password manager, payment-change checks, devices, and what to do if hacked |

**Left out:** certificate expiry, because Workers can't read a site's certificate, and domain registration, because .nz has no RDAP service and WHOIS can show personal details.

## Rules

- A failed lookup is never counted as `pass` or `fix`.
- Fix advice is written in advance and reviewed by a person. Priority order is fixed.
- Each report shows the evidence, the time checked and the rules version.
- A visible version number doesn't prove a site is vulnerable, because hosts can patch old versions themselves.

## Guardrails

- Answers to the ten questions never leave the browser.
- Rate limits, no public list of failing sites, and an ordinary check stores nothing. Email alerts, if switched on, store only what they need for people who sign up.
- The checker refuses private, local and reserved addresses, including after redirects.
- People confirm they own the address or have permission. Owners can opt out.

## Test first

Run the check with five organisations. Go ahead if at least three have fixed something two weeks later. If not, change the report before building more.

## Open decisions

- Who owns the project?
- Who reviews the fix advice?
- Is MIT the right licence?
