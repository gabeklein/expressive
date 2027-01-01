---
"@expressive/orm": minor
---

Run `update` hooks for an upsert that lands on an existing row, after its `insert` hooks. They were skipped, so a browser free to choose an id could change a row past a check or a history kept in an `update` hook.
