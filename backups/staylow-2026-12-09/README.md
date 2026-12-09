# Stay Low site backup (2026-12-09)

Copy of `docs/staylow/index.html` and `docs/staylow/styles.css` taken before the redesign.
Screenshots, icon and the privacy/support/coming-soon pages were not changed by the redesign.

The full pre-redesign site is also at git tag `staylow-site-backup-2026-12-09`.

## Roll back

Restore just these two files:

    cp backups/staylow-2026-12-09/index.html backups/staylow-2026-12-09/styles.css docs/staylow/

Or restore the whole folder from the tag:

    git checkout staylow-site-backup-2026-12-09 -- docs/staylow
    git rm -q docs/staylow/site.css docs/staylow/play.js
