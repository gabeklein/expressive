---
"@expressive/mvc": patch
---

Adding a Model to a `has` pool or a `map` no longer checks every member already there, which made filling one take time quadratic in its size.
