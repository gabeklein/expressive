---
"@expressive/mvc": patch
---

A listener or effect that throws no longer jams its Model: later updates, batch flushes and destroy still dispatch. Once a destroy is pending, every cleanup runs and the first error is rethrown.
