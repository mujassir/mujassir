# staylow.io

Stay Low's website: the pages in `public/`, served by a Cloudflare Worker. Merging does not publish it. To publish:

```bash
npx wrangler deploy
```

`mujassir.com/staylow/…` redirects here, with the same page and query. Installed apps, the App Store, Google Play and invite links use that address, so keep the redirect. Invite links open the game through `docs/.well-known/` on mujassir.com, which stays there.

To try it locally: `npx wrangler dev --host localhost`.

The support form is the shared one: the script is `docs/support-form/` on mujassir.com, and `services/support` answers at `staylow.io/api/support/`.
