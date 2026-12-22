# eOzka Bot Instant Webhook (Cloudflare Worker)

Posts the `<!-- eozka-pr-bot:triage -->` placeholder comment in **< 1 second** on `pull_request` events so contributors see immediate feedback while GitHub Actions runs the full diff, security, and check analysis and updates that same comment in place.

## Deploy in 3 Steps

1. **Convert your GitHub App private key to PKCS#8** (required by Web Crypto API):
   ```bash
   openssl pkcs8 -topk8 -inform PEM -outform PEM -nocrypt -in eozka-bot.private-key.pem -out eozka-bot-pkcs8.pem
   ```
2. **Deploy and set secrets:**
   ```bash
   cd webhook
   npx wrangler deploy
   npx wrangler secret put EOZKA_BOT_APP_ID
   npx wrangler secret put GITHUB_WEBHOOK_SECRET
   npx wrangler secret put EOZKA_BOT_PRIVATE_KEY < eozka-bot-pkcs8.pem
   ```
3. **Wire GitHub App Webhook:**
   - Open your **eOzka Bot** GitHub App settings (`https://github.com/organizations/eOzkahq/settings/apps`).
   - Set **Webhook URL** to your deployed `*.workers.dev` URL.
   - Set **Webhook secret** to the same `GITHUB_WEBHOOK_SECRET`.
   - Ensure **Pull requests** is subscribed under **Subscribe to events**.
