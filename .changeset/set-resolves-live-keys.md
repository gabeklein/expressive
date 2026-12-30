---
"@expressive/orm": patch
---

`await entity.set(patch)` resolves the keys it changed when a live-row notification lands before the write returns. It resolved none.
