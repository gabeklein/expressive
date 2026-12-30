---
"@expressive/orm": minor
---

`await entity.set(patch)` resolves the columns it wrote that changed while the write ran, whichever settles them first - the write or its live-row notification, which left it resolving none. Computed properties are no longer among them. Classes a client build stands in for do the same.
