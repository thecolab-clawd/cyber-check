# Going live on Cloudflare

Nothing has been deployed. Before the first deploy:

1. **Review the fix advice.** A named person reads `src/checks/advice.ts` and the ten questions in `public/app.js`. Then set `ADVICE_REVIEWED` to `true`.
2. **Get the legal page checked** and confirm The Colab's privacy officer. See [legal.md](legal.md).
3. **Choose the Cloudflare account and address.** For a custom domain, add this to `env.production` in `wrangler.jsonc`:
   ```jsonc
   "routes": [{ "pattern": "check.example.nz", "custom_domain": true }], "workers_dev": false
   ```
4. **Check the rate limit IDs** (`namespace_id`) aren't already used in that account.
5. **Deploy:** `npx wrangler login`, then `npm run deploy`.

`npm run deploy` uses the production settings, which switch website checks on for every address.

## Test straight after deploying

These couldn't be tested before a real deploy:

- A site with an expired certificate, both behind Cloudflare and not. `expired.badssl.com` is made for this. Expect "couldn't confirm".
- A site that is behind Cloudflare, and one on the same Cloudflare account.
- That a check stays inside the plan's request limits.
- That the rate limits trigger.

Consider adding Cloudflare Turnstile if bots find it. Watch the abuse address for complaints.
