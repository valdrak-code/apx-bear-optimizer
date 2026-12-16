# v2.5.0 Stable testing

Run from the repository root with Node 24. The checked-in production fixtures allow offline checks.
Each test compares full recommended and Maximum Marches packages, including scores, leader metadata,
troop counts, the coaching candidate, ordered top 12 and candidate and below-floor counts.
Reverse starts with Leader Priority enabled. Both runs validate both outputs.

```sh
cmp app.js app.min.js
node --max-old-space-size=64 tests/engine.cjs test
node --max-old-space-size=64 tests/engine.cjs reverse
```

For a fresh comparison with Git history available, run these commands separately.
Reference regeneration uses the actual app at 292e54c, writes tests/production.json and
needs several GiB. Review the diff before accepting any fixture changes. The previous
worker comes from 9805202. Benchmark output columns are case ID, wall time in ms,
process high-water RSS in KiB, candidate count and JSON character count.
Reference time includes sorting for test comparisons. Use the worker runs for speed comparisons.

```sh
node --max-old-space-size=5700 tests/engine.cjs reference
git diff -- tests/production.json
node --max-old-space-size=5700 tests/engine.cjs before 0 1 2 12
node tests/engine.cjs test 0 1 2 12
```

The browser suite needs Python Playwright with installed browsers. It starts a temporary
loopback HTTP server. Supply individual browser names to isolate failures.

```sh
python -m playwright install chromium firefox webkit
python tests/browser.py chromium firefox webkit mobile
```

The mobile profile uses Pixel 5 settings and requests 4× CPU slowdown on the Chromium page.
That setting may affect the page and dedicated workers differently. A timer verifies that the
page can process events while the worker runs. Held worker replies and an accelerated timeout
exercise recovery deterministically. The network failure test blocks the worker script itself.

## Manual acceptance

Use the development preview or the local server in README. Try Android Chrome and iPhone Safari first.
Keep the leader target at 100,000 unless specified. Enter Infantry, Cavalry and Archers in order.

1. Enter 127,472 / 138,697 / 196,250, four marches, 70,000 cap. Verify idle entry. Start analysis, toggle priority and compare the recommendation and Maximum Marches. Copy both results into a local note and compare counts.
2. Try 325,056 / 262,874 / 468,796 and then 100,000 of each, six marches, 110,000 cap. Scroll while analyzing. Cancel and retry. Edit a count mid-run and verify the old result never appears.
3. Repeat with caps 100,000 and 105,000. Try leader size zero, then zero Archers. Check for stale values. Reset should stay idle.
4. In developer mode check the cache hit counter when switching priorities. Record device, OS, browser, elapsed time and any errors. Include a background and resume cycle on each device.
