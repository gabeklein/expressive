---
"@expressive/orm": patch
---

A failed `Type.get(id)` that is awaited only rejects. It was also thrown as an uncaught error, ending a node process whose caller caught the rejection. Not awaited, it is still reported to `catch` as `setup`.
