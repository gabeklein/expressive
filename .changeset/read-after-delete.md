---
"@expressive/orm": patch
---

On a page, a read sent before a row was deleted and answered after no longer brings the row back. `load`, `one` and lists ask again, so a limit is still filled.

An entity's `set` answered after the page deleted it resolves no keys rather than reject. A `set` or `delete` begun after rejects with `User 1 was deleted.`, as on the server.
