---
"@expressive/dev": patch
---

Adding, removing or renaming a Route's `Frame`, `Index` or `Default` in development applies in place, or reloads where the open path depends on the `Default`. Removing one broke the page until a reload.
