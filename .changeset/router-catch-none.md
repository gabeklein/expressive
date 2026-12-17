---
"@expressive/router": patch
---

`Route#catch` may return `void`, and a `none` route matches below a param segment.
