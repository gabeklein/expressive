---
"@expressive/orm": patch
"@expressive/sql": patch
"@expressive/postgres": patch
---

Prepare connections and `Type.on` hooks for a dev server which replaces them on an edit: a replaced connection frees its classes and closes its handle, an open transaction on it fails and rolls back, rows of `Memory`, in-memory SQLite and in-memory PGlite pass to the one taking its place, and hooks registered by a module can be removed when it runs again.
