---
'@expressive/react': patch
---

Drop the subscription of a render React discards before committing. A `Model.get()` hook or a subcomponent which read a value and then suspended stayed subscribed to it for as long as the model lived, so the model never saw its readers leave. It is now dropped once React releases the attempt (via `FinalizationRegistry`, so at garbage collection; runtimes without it keep the previous behavior).
