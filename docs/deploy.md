# Going live on Cloudflare

A test version is at https://check.thecolab.dev. Before a full public launch:

1. **Review the fix advice.** A named person reads `src/checks/advice.ts`, `src/checks/explain.ts` and the ten questions in `web/src/components/Questions.tsx`. Then set `ADVICE_REVIEWED` to `true`.
2. **Get the legal page checked** and confirm The Colab's privacy officer. See [legal.md](legal.md).
3. **Choose the Cloudflare account and address.** For a custom domain, add this to `env.production` in `wrangler.jsonc`:
   ```jsonc
   "routes": [{ "pattern": "check.example.nz", "custom_domain": true }], "workers_dev": false
   ```
4. **Check the rate limit IDs** (`namespace_id`) aren't already used in that account.
5. **Check the KV store.** `wrangler.jsonc` asks for one called `FEEDS` without an ID, and Wrangler should create it on the first deploy. It holds release data and notice links only.
6. **Deploy:** `npx wrangler login`, then `npm run deploy`.

`npm run deploy` uses the production settings, which switch website checks on for every address.

## Test straight after deploying

These couldn't be tested before a real deploy:

- A site with an expired certificate, both behind Cloudflare and not. `expired.badssl.com` is made for this. Expect "couldn't confirm".
- A site that is behind Cloudflare, and one on the same Cloudflare account.
- That a check stays inside the plan's request limits.
- That the rate limits trigger.
- That the timer runs and `FEEDS` fills up. Run it once by hand from the Cloudflare dashboard. NCSC's site or GitHub may block or limit Cloudflare's addresses. If so, older notices stay up and the page says they're out of date.
- **CPU time.** Reading a large homepage or refreshing notices may take more than the free plan allows. Check the plan's limits, and use a paid plan if checks get cut off.
- **That sites not on Cloudflare aren't reported as using it.** Workers might add their own `cf-ray` or `server` header to responses.
- The scan on a few real phones, including an older one.

Consider adding Cloudflare Turnstile if bots find it. Watch the abuse address for complaints.

## Updating the live site to 0.3

This release adds the matching numbers, the shorter scan, and the site's own title, logo and icon. **Leave `SCREENSHOTS` and `ALERTS` set to `"off"`.** Each has its own setup below, and alerts need sign-off from people first.

You need Node 24, or 22.19 or later in the 22 line, and access to the Cloudflare account that already runs the live site. A person can use `npx wrangler login`. An agent needs `CLOUDFLARE_API_TOKEN` (Cloudflare's "Edit Cloudflare Workers" template should do) and `CLOUDFLARE_ACCOUNT_ID`, set in its environment and never written to a file. If the config sets a route or custom domain, the token has to cover the `thecolab.dev` zone.

**Without a terminal, Wrangler doesn't stop to ask.** It answers yes for you, creates a missing KV store, and can move a custom domain from one Worker to another. So steps 2 and 3 both have to pass before you deploy. **If you can't confirm something in them, stop and ask the person who runs the account.** Don't guess.

**1. Get the code and test it**

Use a fresh clone, so you don't lose changes in the copy used for the last deploy.

```sh
git clone https://github.com/thecolab-clawd/cyber-check.git && cd cyber-check
grep RULES_VERSION src/config.ts   # must say 2026-12-28.1. If not, the pull request isn't merged yet, so stop
npm ci
npm test && npm run typecheck
```

**2. Confirm you have the right Worker, and write down the way back**

```sh
npx wrangler deployments status --env production
```

This must show a deployment. **If it fails or finds nothing, stop.** You have the wrong account, or the live Worker has another name. Write down the version ID. It's what you go back to.

Then check which Worker is behind the live address, in the dashboard or with these. They only read:

```sh
cfget() { curl -s -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/workers/$1"; }
cfget 'domains?hostname=check.thecolab.dev'   # "service" is the Worker's name. Empty means it uses a route instead, so look in the dashboard
cfget scripts/cyber-check/subdomain           # "enabled" is workers_dev, "previews_enabled" is preview_urls
npx wrangler versions view VERSION-ID --env production   # the live bindings, including the FEEDS ID
```

**3. Match the live settings**

The repo has no `routes`, no `workers_dev` setting and no ID for `FEEDS`, so whoever deployed last may have had their own changes. Compare `wrangler.jsonc` with the copy they used, or with the Worker's settings in the dashboard. Then set these in `env.production`:

- **`name`:** the live Worker's name, if it isn't `cyber-check`. Then repeat step 2.
- **`FEEDS`:** add the live store's ID: `"kv_namespaces": [{ "binding": "FEEDS", "id": "THE-LIVE-ID" }]`. The ID isn't a secret. Without one, Wrangler 4.176.2 normally keeps the connected store, but makes a new one if it can't read the live settings.
- **`routes`:** if the last deploy's copy had them, carry them over. If the address was set up in the dashboard, leave them out, and Wrangler leaves it alone.
- **`workers_dev`:** set `true` or `false` to match the dashboard. With no `routes` and no setting, Wrangler switches the public `workers.dev` address on.
- **`preview_urls`:** set `true` or `false` to match as well.
- **`ratelimits`:** carry over any changed `namespace_id`.

Keep the `vars` and `triggers` from this version. Then run `npm run build`, which is a dry run and uploads nothing. It should list `FEEDS`, `LIMIT_CLIENT`, `LIMIT_TARGET`, `MODE ("production")`, `SCREENSHOTS ("off")`, `ALERTS ("off")`, `ALERTS_ORIGIN` and `ALERTS_FROM`, and no browser, database or email.

**4. Deploy**

```sh
npm run deploy -- --strict
```

`--strict` is a partial safety net. Without a terminal, it stops if the last change was made in the dashboard and would be overwritten. It doesn't notice other differences, or a custom domain that belongs to another Worker, which is why step 3 matters.

- **If it stops over dashboard changes,** add them to `wrangler.jsonc` and try again. If it stops for another reason, ask the person who runs the account. Don't drop `--strict` to get past it.
- **If it fails with any other error, the new code may already be live.** Wrangler uploads the code first and the domains and timers after. Do step 5 and run `npx wrangler deployments status --env production` before you retry or go back.

**5. Check it's live**

```sh
curl -s https://check.thecolab.dev/api/config
# {"mode":"production","previewSites":[],"rulesVersion":"2026-12-28.1","screenshots":false,"alerts":null}
curl -sI https://check.thecolab.dev/ | grep -i content-security-policy   # should include: img-src 'self' blob:
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://check.thecolab.dev/api/alerts/signup   # 404, because alerts are off. It was 404 before as well
```

`rulesVersion` is the proof. Before this release it was `2026-12-22.4`. Then, in a browser, on a phone as well:

- Watch the example, then check a site you own. The scan should take about 15 to 18 seconds, and show the site's logo or icon.
- The numbers at the top should match the list under them, and "Stuck? Ask the Colab" should open the contact page.
- There should be no "Get alerts" section.
- In the dashboard, the Worker should have two timers: `17 */6 * * *` and `41 * * * *`. The second does nothing while alerts have never been set up.

**To go back**

```sh
npx wrangler rollback VERSION-ID --env production
```

That puts the old code, pages and bindings back straight away. You can also do it from the Worker's deployments page in the dashboard. Cloudflare keeps [the last 100 versions](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/) for this. It doesn't change what's stored in `FEEDS`, which is fine, because both versions read the same data. Expect the new hourly timer, routes and the `workers.dev` setting to stay as they are, because Wrangler's rollback doesn't touch them. With the hourly timer, the old version just refreshes its notices more often. You can remove `41 * * * *` in the dashboard. Check that `rulesVersion` is `2026-12-22.4` again.

## Extra 1: a picture of the homepage

1. In `env.production` in `wrangler.jsonc`, remove the `//` in front of `"browser"` and set `"SCREENSHOTS": "on"`.
2. Deploy, then run a check on your own site. The picture should arrive a few seconds after the checks finish.
3. **Test the walls.** On a site you own, add a page that redirects to `http://127.0.0.1/` and one whose script tries to load a file from an address not in its HTML. Neither should show up in the picture.

**Cost** ([Cloudflare's prices](https://developers.cloudflare.com/browser-run/pricing/), December 2026):

- Free plan: 10 minutes of browser time a day, and [one picture every 10 seconds](https://developers.cloudflare.com/browser-run/limits/). At about 5 seconds each, that's about 120 pictures a day. After that, people see the site's sharing picture instead.
- Paid plan (from US$5 a month): 10 hours a month included, about 7,200 pictures. Then US$0.09 an hour, or about 13 US cents per 1,000 pictures.
- The 5 seconds is our estimate. Check the real figure in the dashboard.

**To switch it off:** set `"SCREENSHOTS": "off"` and deploy.

## Extra 2: email alerts

**First:** name a privacy officer, decide what you'd do if the data leaked, and get [the alerts questions](legal.md#what-a-lawyer-needs-to-check) checked.

Needs the Workers Paid plan (from US$5 a month), because Cloudflare only [sends to any address](https://developers.cloudflare.com/email-service/platform/pricing/) on that plan. It includes 3,000 emails a month, then US$0.35 per 1,000. We don't expect the database to add to that. Email Sending is in beta, and new accounts start with a daily limit Cloudflare doesn't publish.

1. **Sending address.** In the Cloudflare dashboard, open Email Sending, choose Onboard Domain and use a subdomain such as `check.thecolab.dev`. The domain has to use Cloudflare DNS. It adds SPF and DKIM records, and **a strict DMARC record if there isn't one**. If anything else sends email from that name, sort that out first.
2. **Turn off sent-message previews** for that domain. They keep a copy of each email for about seven days. They're [on by default for new domains](https://developers.cloudflare.com/email-service/platform/changelog/).
3. **Database:** `npx wrangler d1 create cyber-check-alerts --location oc`. Put the ID it prints into the `d1_databases` line.
4. In `env.production`, remove the `//` in front of `"d1_databases"` and `"send_email"`. Check `ALERTS_ORIGIN` is the address the production site really uses, because every emailed link points there, and that `ALERTS_FROM` is right.
5. **Create the tables:** `npx wrangler d1 migrations apply cyber-check-alerts --env production --remote`
6. **Set the secret:** `openssl rand -base64 48 | npx wrangler secret put ALERTS_SECRET --env production`. Nobody needs to see it or keep a copy. Never change it while people are signed up, or their sign-ups become unreadable.
7. Set `"ALERTS": "on"` and deploy. If any part is missing, alerts stay off and the rest of the site works as normal.

**Then test it:**

- Sign up with an address at a domain you own. Confirm, open the manage link, then stop. Check the `alerts` table is empty.
- Sign up with a Gmail address. It should ask for a DNS record.
- Check the emails don't land in junk, and that Gmail's own unsubscribe button works.
- Leave one sign-up on overnight, then open its link. "Last looked" should show a time.

**To switch it off:** set `"ALERTS": "off"` and deploy. Sign-ups, checks and emails stop. People can still see, renew and stop their alerts, as long as the database, email and secret stay in place. The hourly clean-up keeps running, and deletes everyone after about two months off. If it's for good, delete the lot: `npx wrangler d1 delete cyber-check-alerts`, and put the `//` back in front of `"d1_databases"` before the next deploy. A deleted list means old unsubscribe links stop working, but no more emails can be sent.
