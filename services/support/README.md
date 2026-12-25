# App support service

A Cloudflare Worker behind the form on every app's support page (`docs/<app>/support/`, or `sites/staylow/public/support/`; form in `docs/support-form/`).

1. The form sends a request. The Worker checks it, asks Turnstile whether a person sent it, and saves it in D1.
2. It opens an issue in the private repository `mujassir/support-inbox`, labelled `app: …` and `type: …`. If GitHub is down, a job tries again every 15 minutes.
3. Adding the **`publish`** label to an inbox issue raises a public issue in the app's own repository, with only the title and the message. Each inbox issue links to that repository. The inbox issue gets a comment with the link. The public issue has no link back.
4. After 12 months the request is deleted from D1 and its inbox issue is labelled `delete-due`. **Delete those issues by hand.**

**Testers.** An app with `testing` in `src/apps.ts` also takes requests to join its Google Play test, from its testing page (`docs/<app>/android/`). They arrive labelled `type: tester`, and can't be published. Add the email to the closed test's tester list in Play Console, tell the person by email, and close the issue.

Before adding `publish`, edit anything personal out of the title and message. The Worker refuses if it finds an email address there, but it cannot spot names or other details.

| | |
|---|---|
| Production, the form | `https://mujassir.com/api/support/requests`, and `https://staylow.io/api/support/requests` for Stay Low |
| Production, GitHub's webhook | `https://support-api.mujassir.com/v1/github` |
| Staging | `https://support-api-staging.mujassir.com`. Its issues are labelled `test` and can't be published |
| Local | `npm run dev` (port 8788) |

## Develop

```bash
npm install --legacy-peer-deps
echo 'TURNSTILE_SECRET=1x0000000000000000000000000000000AA' > .dev.vars   # Turnstile's public test secret
npm test
npm run typecheck
npm run dev
```

Serve `docs` on port 8080 to use the form with it: on `localhost` it talks to port 8788.

## Set up, once

1. **GitHub App** (GitHub, Settings, Developer settings, GitHub Apps, New):
   - Repository permissions: Issues, read and write. Nothing else.
   - Webhook URL: `https://support-api.mujassir.com/v1/github`, with a long random secret. Subscribe to the event **Issues**.
   - Install it on `support-inbox` and the six app repositories in `src/apps.ts`.
   - Note the App ID and generate a private key (a `.pem` file).
2. **Turnstile** (Cloudflare dashboard): add a widget for `mujassir.com` and `staylow.io`, mode Managed. Put its site key in `SITE_KEY` in `docs/support-form/form.js`. For staging, add another widget for `localhost`.
3. **Database**: `app-support-production` exists and has its tables. After adding a migration: `npx wrangler d1 migrations apply DB --remote --env production`. For staging, run `npx wrangler d1 create app-support-staging`, add the `database_id` it prints to `wrangler.jsonc`, then apply the migrations with `--env staging`.
4. **Secrets**, then deploy:

```bash
npx wrangler secret put TURNSTILE_SECRET --env production
npx wrangler secret put GITHUB_APP_ID --env production
npx wrangler secret put GITHUB_WEBHOOK_SECRET --env production
npx wrangler secret put GITHUB_APP_KEY --env production < path/to/key.pem
npm run deploy:production
```

Keep the `.pem` file out of this repository, which is public, and delete it once the secret is set.

The form stays hidden on the live site while `SITE_KEY` is empty.

## Add an app

A line in `src/apps.ts`, a label `app: <key>` in `support-inbox`, the GitHub App installed on its repository, and on its support page the stylesheet, the script and:

```html
<section class="support-form" data-app="<key>" hidden><h2>Send a message</h2></section>
```

Its privacy page needs the "If you contact support" section too.

## Look up and delete

```bash
npx wrangler d1 execute DB --remote --env production --command "SELECT app, COUNT(*) FROM requests GROUP BY app"
npx wrangler d1 execute DB --remote --env production --command "DELETE FROM requests WHERE reference = 'RUN-1042'"
```

When someone asks for their message to be deleted, delete the inbox issue as well.
