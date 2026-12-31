---
"@expressive/react": patch
---

A streamed server render keeps its instances until the request is done. Garbage collection could destroy a provider while content beneath it was still loading, which failed the request with `Could not find … in context`.

Teardowns on the server need `Context.get(root).pop()`. Without it a request's instances are freed with it, and their teardowns may never run.
