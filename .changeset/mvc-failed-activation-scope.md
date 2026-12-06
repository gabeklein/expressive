---
"@expressive/mvc": patch
---

A Model whose activation throws no longer destroys an unrelated Model constructed after it in the same tick - only the Models its own fields built, and those built during the failed activation.
