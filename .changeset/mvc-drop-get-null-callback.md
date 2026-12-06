---
"@expressive/mvc": minor
---

Breaking: `get(null, callback)` is removed. Listen for destroy with `set(null, callback)`, which matches `set(key, callback)` for other keys. A leftover `get(null, callback)` is a type error; untyped, it returns the status and the callback never runs. `get(null)` still reads whether the instance is destroyed.
