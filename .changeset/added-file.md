---
"@expressive/dev": patch
---

In dev, the server runs the file an import now resolves to when one is added beside the file in use, or takes its place, such as `rule.ts` beside `rule/index.ts`. It kept running the old one until a restart, gates included.
