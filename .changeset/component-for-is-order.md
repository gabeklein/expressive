---
"@expressive/mvc": patch
---

`<Component for={Class} is={...}>` calls `is` before the instance's `new()` when `for` changes to another class, as it does on mount. It ran after, so `new()` missed the values `is` returned. An `is` which throws then leaves nothing provided, and is called again with a new instance on the next update.
