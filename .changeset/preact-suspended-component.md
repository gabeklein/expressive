---
'@expressive/react': patch
---

Under `/compat`, a Component shown again after content beside it loads is the same instance, not a destroyed one. A page behind an async `redirect` shows once the guard allows it, and one which refuses reaches `catch` with its own error on Preact 10.29.8.
