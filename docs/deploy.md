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

## Updating to version 2.1

Merge, then `npm install` and `npm run deploy`. Both extras stay off, and the site's title, logo and icon appear without any setup. If you added `routes` or a KV ID to your own copy of `wrangler.jsonc`, keep them.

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
