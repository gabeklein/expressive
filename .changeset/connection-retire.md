---
"@expressive/orm": patch
"@expressive/postgres": patch
---

Prepare connections and `Type.on` hooks for a dev server which replaces them on an edit: a replaced connection frees its classes and closes its handle, `Memory` rows pass to the one taking its place, and hooks registered by a module can be removed when it runs again.
