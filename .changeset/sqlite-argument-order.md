---
"@expressive/sql": patch
---

Bind each argument of a `Query` template to its own placeholder on SQLite.

Before, values could swap when SQL placed them in another order than the function used them - a condition ahead of in-memory rows, conditions grouped after another, or an argument selected after another was compared. A query then returned the wrong rows, and an `update` or `delete` could write to them.
