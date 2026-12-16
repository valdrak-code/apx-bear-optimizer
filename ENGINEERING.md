# APX engineering notebook · v2.5.0 Stable

## Audit and incident

Previous production reference 292e54c (v2.4.10) has identical app.js and app.min.js.
Its render path synchronously calls analyze on cache misses, including initialization,
reset and uncached priority changes. The fire button fills both caches. Each analysis
builds a full array plus a forced Maximum Marches pool. Retention, sorting, allocation
and main-thread work explain a reproducible freeze risk. No individual mobile incident
was profiled, so the exact failure on affected phones remains unconfirmed.

The development history from ec1981c through 9805202
moves work to a classic worker, guards against duplicates and obsolete replies,
invalidates on edits, repairs the zero leader initialization path, reuses leaders,
limits transfer to a summary and shares the candidate pool. The last implementation
still retained millions of objects, scored the initial priority twice and used a 120 s
watchdog. Its small message hid the size of its live heap.

## Runtime

- The HTML loads app.min.js, a byte copy of app.js. Keep them identical. The only
  calculation engine is optimizer-worker.js. Ship all three with index.html at the
  same origin and relative directory. Update asset query versions together.
- Only the fire button launches a worker. A fresh worker owns one input snapshot.
  The UI checks worker identity, engine version and both input cache keys. Changing
  priority during a run affects rendering only. Editing inputs, cancelling, resetting,
  failing or timing out terminates work and clears results. The 30 s watchdog bounds
  an active page. OS suspension can pause timers.
- Developer mode is local. Total time includes launch, response and synchronous
  rendering up to the diagnostics update. Generation and scoring/ranking sum batch
  timings including replay, subject to browser timer resolution. Worker elapsed
  excludes transfer. JSON bytes estimate payload size, not structured-clone cost.
  Hits count cached priority switches and misses count explicit calculation requests.
  Below-floor candidates can win. They are not all invalid.

## Rules and equivalence

1. Keep the 50-troop descending scan, exact individual counts, both construction paths,
   10/10/80 standard leader ideal and all flexible targets and backfill rules. A valid
   joiner has Cavalry ≤ Archers and Infantry ≤ max(Cavalry, Archers). Thus three
   times the available Archers per march bounds its size.
2. Deduplicate identical leader mode and counts before scanning. Their remaining
   inventory and joiner options match. First metadata wins. Standard joiners add
   troops monotonically. A full-pool composition still payable after reserving a
   leader must follow the same steps. Recompute advanced eligibility. Ceilings at
   or above available Archers yield identical standard allocations.
3. Leader-reference scores cannot exceed 45 × fill + 40 × size fraction + 15 + 5
   and a possible 3 advanced bonus. Target size bounds both fractions. Skip only
   targets unable to improve the first winner. Keep the extra 32k target independent
   of fraction ordering.
4. Rank one size batch at a time. Preserve enumeration order, rounded scores,
   first ties and the original leader-quality tolerance. Avoid parallel reductions
   because the tolerance comparison need not be transitive. Keep the stable top 12,
   highest eligible coaching ratio and separate score winners per strategy. A
   candidate above the 32k floor supersedes any below it. If all are below, largest
   size wins first. Joiner-priority forced maximum only considers joiner-first.
5. Replay larger sizes for the winning march count with the original filled-variant
   thresholds. Every larger size is eligible for the floor pool if the winner was,
   and otherwise all sizes were below floor. Stop after the first qualifying size
   because size dominates score, then Archer ratio. Clone the recommendation when
   it already uses the maximum. Replay is excluded from unique candidate counts.

## Verification

See TESTING.md for commands, fixture generation and manual scenarios. Seed 250
supplements named cases with one case per supported cap. Hashing complete serialized
packages makes metadata and ranking drift visible. To investigate a mismatch, inspect
the case ID and both raw objects before changing any fixture. Production remains
the authority. Fixtures exercise a finite sample, not every possible inventory.

All 25 cases passed in both starting orders with a 64 MiB V8 old-space limit
(50 distinct priority outputs, each checked twice). This is a heap constraint,
not a limit on total process memory. Case 2 generated 3,745,471 candidates per
priority and returned about 16.8 kB in JSON. No recommendation differences surfaced.

### Worker benchmarks

Node 24.22.3 on two shared Linux vCPUs. Median of three fresh processes per build,
in case order 0, 1, 2, 12. Timed worker handler plus compact result hashing without
browser startup or transfer. The prior build had extra heap headroom per TESTING.md.
Leader target 100,000 throughout. Median process peak RSS across the four cases
fell from 1437 MiB to 77 MiB. These are development comparisons, not production
phone measurements.

| Inventory | Marches | Cap | 9805202 ms | 94f0575 ms | Speedup |
| --- | ---: | ---: | ---: | ---: | ---: |
| 100k each | 6 | 110,000 | 2933 | 521 | 5.6× |
| Small | 4 | 70,000 | 2161 | 299 | 7.2× |
| Large | 6 | 110,000 | 7375 | 804 | 9.2× |
| 100k each | 4 | 70,000 | 1297 | 162 | 8.0× |

### Browser checks

Headless Linux Playwright runs on the served files passed explicit-only start, duplicate
protection, mid-run priority switch, cached toggle, copy without a new job, cancellation,
stale delivery, input invalidation, injected error, shortened timeout, real blocked script,
retry, repeated output, zero leader, no setup, reset, incompatible response and normal
mode without diagnostics. Page heartbeat timers continued during the two substantial runs.
Single observations below include launch through UI render in developer mode.

| Engine | 100k ms | Large ms | Cached switch ms |
| --- | ---: | ---: | ---: |
| Chromium 156 | 699 | 966 | 3.1 |
| Chromium 156 Pixel 5 profile, page slowdown requested | 570 | 1208 | 6.5 |
| WebKit 26.5 | 1458 | 1378 | 3 |
| Firefox 153 | 2533 | 3251 | 2 |

Firefox shared CPU with fixture generation. This container required disabling Firefox's
content sandbox for the isolated loopback test after child processes crashed. No such
setting belongs in the app or user browser. WebKit used local runtime libraries. Neither
WebKit nor mobile emulation verifies Apple Safari or Android Chrome. Timings vary with
contention and worker scheduling. These historical benchmarks used local servers and simulated mobile profiles.

## Follow-up

- Verify device memory, background resume, touch interactions and clipboard permissions
  on physical devices. Review the 30 s timeout against real low-end measurements.
- Keep the existing formation grade unchanged pending a separate decision. Production
  compares the absolute Infantry count with fractional thresholds 0.13 and 0.20 in
  formationQualityGrade. With at least one Infantry, these bonus branches cannot fire.
  This affects visible grades. The optimizer score uses the ratio separately.
- Keep Compare Mode, explanations, copy polish and independent versioning on the roadmap.
  See CLOUDFLARE_DEPLOY.md for the stable release and rollback procedure.

## Stable release

Manual acceptance and community testing passed. The stable UI uses the approved
3894eaf formation order and the same worker bytes. The worker reports ENGINE_VERSION
2.5.0. Its unused historical source label is independent of the application version.
Future allocation and grading reviews are tracked in ROADMAP.md.
