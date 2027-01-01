---
"@expressive/mvc": patch
---

A `set()` factory that returns `undefined`, or resolves to it, settles the field. Reads suspended forever, where `null` worked.
