---
"@expressive/mvc": minor
---

Breaking: `get(null, callback)` is removed. Listen for destroy with `set(null, callback)`, which matches `set(key, callback)` for other keys. `get(null)` still reads whether the instance is destroyed.
