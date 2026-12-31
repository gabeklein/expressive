---
"@expressive/sql": minor
---

A forced rebuild on SQLite keeps `CHECK`, `COLLATE`, generated columns, table constraints, `STRICT`, and `UNIQUE` and `REFERENCES` on columns the class doesn't declare - it dropped them without a word. It keeps the id counter too, so the id of a deleted last row isn't used again. Where it can't keep one, as with a generated column the class declares, `sync` and `plan` name it and nothing changes. A `unique` column with a `COLLATE` is checked for repeats under it, so `a` and `A` repeat under `NOCASE`.
