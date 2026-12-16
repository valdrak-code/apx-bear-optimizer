# Production release checklist

## Mandatory public changelog checks for every release

These steps apply to major and minor versions, patches and hotfixes.

1. Before publishing, update `changelog.html` in the release commit. Confirm the diff against the last production revision includes the public changelog. Put the application version in the newest article heading and version badge. Consolidate candidate changes, retain older releases and qualify benchmark results.
2. From the release checkout, run `python tests/changelog.py http://127.0.0.1:3000/` with the local server described in README. Review desktop and narrow mobile layouts.
3. After Cloudflare reports success, run `python tests/changelog.py` from that checkout. It follows the public navigation link in fresh browser contexts and checks HTTP 200, published HTML excluding the Cloudflare analytics beacon, version agreement, history and layout. Inspect the rendered page for readable formatting.
4. Record the public URL, verified version, commit and results in the release report. If the page is stale, missing, misformatted or inconsistent, resolve it and repeat verification before declaring the release complete.

## v2.5.0 Stable deployment and rollback

Production is https://apxtools.org/ and the production branch is main.
Before release the homepage and versioned application script matched commit
`292e54c5c965763e0b1a7a940ad7a9b168e63e5d`. This is the rollback point.
The annotated v2.5.0 tag identifies the release merge. Its first parent must be the rollback point.

### Publish and verify

Run TESTING.md, compare app.js with app.min.js and verify the worker against 3894eaf.
Merge dev/v2.5.0-stability into main with a merge commit. Publish main and the annotated
tag together. Check Cloudflare production deployments for the merge SHA. Confirm the
custom domain returns the tagged HTML, script, stylesheet and worker with the versioned
URLs in the build. Test a fresh desktop and mobile profile with both priorities, copy
output, cancellation and a second run. A Git push alone does not verify deployment.

### Restore

If a critical production check fails, stop the rollout. In Cloudflare Pages select the
last successful production deployment matching the rollback point and roll it back.
For a Git-connected deployment also revert the merge to keep main consistent.
From a clean checkout with no intervening changes run

```sh
git fetch origin --tags
git switch main
git pull --ff-only origin main
test "$(git rev-parse HEAD)" = "$(git rev-parse 'v2.5.0^{commit}')" &&
  test "$(git rev-parse v2.5.0^1)" = 292e54c5c965763e0b1a7a940ad7a9b168e63e5d &&
  git revert -m 1 --no-edit v2.5.0 &&
  git diff --exit-code 292e54c HEAD &&
  git push origin main
```

If newer changes exist, review the revert separately. Preserve the tag and history.
Verify the previous homepage and script against the rollback commit, then run a small
calculation. For direct uploads, restore the previous production deployment in Cloudflare
as the Git revert alone will not publish those files.
