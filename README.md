# APX Tools Bear Hunt Optimizer

[Production](https://apxtools.org/) **v2.5.0 Stable** · Adaptive Formation Engine 2.5.0

From the repository root, run `python3 -m http.server 3000 --bind 127.0.0.1` and open
[the optimizer](http://127.0.0.1:3000/) or [local diagnostics](http://127.0.0.1:3000/?dev=1).
Use HTTP so the browser can load the same-origin worker. No npm install or build step is required.

See [testing](TESTING.md), the [engineering notebook](ENGINEERING.md), [rules](OPTIMIZER_RULES.md) and [roadmap](ROADMAP.md).
See [deployment and rollback](CLOUDFLARE_DEPLOY.md) for release procedures.

Every release, including minor updates and hotfixes, must update and verify the [public changelog](https://apxtools.org/changelog.html). Follow the [mandatory release checklist](CLOUDFLARE_DEPLOY.md).
