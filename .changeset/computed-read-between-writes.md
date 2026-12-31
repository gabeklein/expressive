---
"@expressive/mvc": patch
---

A getter read between two writes in the same tick follows both. It kept the value from the first read until a later write, with effects and renders showing it too. A getter which reads another getter also follows at once. A `set(callback)` listener still runs during the write, and may read the value from before it. Once its model is destroyed, a getter keeps the last value it had.

`await state.set()` resolves after a write to a child whose owner has a getter reading it, and listeners get the settle signal after a silent `event()`.
