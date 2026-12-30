---
"@expressive/orm": patch
---

`await entity.set(patch)` resolves the columns it wrote whose value changed, whichever settles them first - the write or its live-row notification, which left it resolving none. Computed properties are no longer among them.
