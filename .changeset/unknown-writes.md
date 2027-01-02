---
"@expressive/orm": minor
---

`insert`, `new`, `update` and `Query` writes throw for a key that isn't a column, naming it - before, its value was dropped. A key whose value is `undefined` is still ignored, and `entity.set` still skips such keys.
