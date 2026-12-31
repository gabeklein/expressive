---
"@expressive/cli": patch
---

An unknown command in a shared bin names the packages that failed to load, as one may provide it. Before, `acme serve` said only that `serve` is unknown when `@acme/site`, which names itself `serve`, threw on import.
