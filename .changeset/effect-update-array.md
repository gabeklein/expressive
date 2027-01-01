---
"@expressive/mvc": patch
---

The second argument of a `get(effect)` callback is typed as always an array, as it is - empty on the first run. No `?.` or fallback is needed to read it.
