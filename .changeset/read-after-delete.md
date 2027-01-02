---
"@expressive/orm": patch
---

On a page, a read sent before a row was deleted and answered after no longer brings the row back. `load`, `one` and lists ask again, so a limit is still filled.
