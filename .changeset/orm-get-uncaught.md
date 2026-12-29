---
"@expressive/orm": patch
---

A failed `Type.get(id)` that is awaited only rejects. It was also thrown as an uncaught error, ending a node process whose caller caught the rejection.

- Not awaited before it fails, it is still reported. A `Model.on({ catch })` hook no longer sees an awaited one; a hook on the entity's own class does.
- An unawaited `get` or `Type.new` failure is reported even when an awaited one failed with the same error object.
