---
"@expressive/mvc": patch
---

A listener or effect that throws no longer stops the others or jams its Model: the rest of the pass, later updates, batch flushes and destroy still dispatch, the first error is rethrown and the rest reported as `effect` errors.
