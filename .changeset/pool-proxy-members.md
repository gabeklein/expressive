---
"@expressive/mvc": patch
---

A `has` pool and a `map` take a Model read through a tracking proxy as the instance behind it. In a getter, `this.table.selected.has(this)` was always false, and `add(this)` stored the proxy, so `has(row)` was false after it.
