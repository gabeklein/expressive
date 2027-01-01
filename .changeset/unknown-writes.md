---
"@expressive/orm": minor
---

`insert`, `new` and `update` throw for a key that isn't a column, naming it - before, its value was dropped. A key whose value is `undefined` is still ignored, and so is any in `entity.set`.
