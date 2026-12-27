# staylow.io

Stay Low's website: the pages in `public/`, served by a Cloudflare Worker. Merging does not publish it. To publish:

```bash
npx wrangler deploy
```

`mujassir.com/staylow/…` redirects here, with the same page and query. Installed apps, the App Store, Google Play and invite links use that address, so keep the redirect. Invite links open the game through `docs/.well-known/` on mujassir.com, which stays there. `public/.well-known/` here does the same for `staylow.io/join/`, for app versions that ask for that address.

To try it locally: `npx wrangler dev --host localhost`.

The support form is the shared one: the script is `docs/support-form/` on mujassir.com, and `services/support` answers at `staylow.io/api/support/`.

On Android the App Store buttons go to the Android test page instead: `public/store.js`. When the app is public on Google Play, change the address and words there.
