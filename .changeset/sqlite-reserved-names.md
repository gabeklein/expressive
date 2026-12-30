---
"@expressive/sql": patch
---

A class whose table is a reserved word - `Group`, `Order` - syncs on SQLite. Before, creating or changing its table failed with a syntax error.
