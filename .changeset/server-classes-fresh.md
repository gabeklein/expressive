---
"@expressive/dev": patch
"@expressive/web": patch
---

In dev, `api/` keeps working after its database tables are edited. A changed field or method on one could fail every query across a relation until the server restarted, any edit could fail with `already has assigned connection` where tables and connection sit in separate files, and `on` hooks could run twice.

For now, an edit to server code reloads all of the app's server modules, in-memory state included, where one to a module exporting only classes used to patch them in place. Classes in the browser still are.
