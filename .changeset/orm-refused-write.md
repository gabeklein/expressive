---
"@expressive/orm": minor
"@expressive/sql": minor
"@expressive/postgres": minor
---

A client's update or delete of a row outside the class's `write` filter is refused as `denied`, and its entity keeps its values and stays alive. Before, the row was left unchanged but the write resolved, so the entity showed the edit or was destroyed. Under a filter, an id with no row gets the same refusal, so a caller can't tell a row it may not write from one that doesn't exist - a repeated delete under a filter now rejects too.
