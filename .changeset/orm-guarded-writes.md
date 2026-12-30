---
"@expressive/orm": patch
"@expressive/sql": patch
"@expressive/postgres": patch
---

A page's update, delete or upsert held to a `write` rule's filter carries the filter in the write itself. Before, the row was checked first and written by id after, so one that left the rule in between - given to another owner, say - was still written. It is now left alone, and the write refused as `denied`.

A driver without `prepare` refuses such a write as `failed`.
