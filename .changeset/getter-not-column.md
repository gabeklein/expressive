---
"@expressive/orm": patch
---

A getter on an entity is no longer typed as a column. `insert`, `new`, `update`, `set`, filters, query rows and `Query` tables leave it out, as they already did at run time. A column declared `readonly` is left out too - drop the modifier.
