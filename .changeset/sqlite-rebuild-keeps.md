---
"@expressive/sql": minor
---

A forced rebuild on SQLite keeps `CHECK`, `COLLATE`, generated columns, table constraints, `STRICT`, and `UNIQUE` and `REFERENCES` on columns the class doesn't declare - it dropped them without a word. It keeps the id counter too, so the id of a deleted last row isn't used again. Where it can't keep something - a generated column the class declares, `ON CONFLICT`, `DEFERRABLE`, `WITHOUT ROWID` - `sync` and `plan` name it and nothing changes. A `unique` column with a `COLLATE` is checked for repeats under it, so `a` and `A` repeat under `NOCASE`.

A column on the class still follows the class. Where a rebuild is due, `sync` and `plan` now name each `DEFAULT`, `UNIQUE`, `REFERENCES`, `ON DELETE` or `ON UPDATE` the class doesn't give it, and `sync(true, true)` drops it.
