---
"@expressive/mvc": patch
---

Adding a Model to a context no longer visits its child contexts when none of them waits for that type. Appending to a list whose rows are mounted took time quadratic in its length.
