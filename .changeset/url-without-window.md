---
"@expressive/url": patch
---

`BrowserRouter` keeps its history in memory where there is no `window`, so `go`, `back` and links work there. They used to throw.
