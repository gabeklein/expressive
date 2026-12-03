---
"@expressive/mvc": patch
---

Destroying a Model before it activates, in the same tick it was constructed, now destroys the still-pending Models only its fields hold - plain fields and array members, not `_` fields - and releases Models an instruction field was given or replaced, instead of leaving them to report `unused` at the next microtask.
