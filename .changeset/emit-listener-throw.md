---
"@expressive/mvc": patch
---

A listener or effect that throws no longer jams its Model: later updates and destroy still dispatch, so cleanups run. A throw during the initial event no longer resends it on every later update.
