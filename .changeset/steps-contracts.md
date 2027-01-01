---
"@expressive/steps": patch
---

JSDoc and the skill now carry what only the repository's reference pages said: pending values, steering a run in progress, gate re-entry, which hooks fire. `then.signal` is documented as it behaves - an outside `then.end()` does not abort it.
