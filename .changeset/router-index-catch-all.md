---
"@expressive/router": patch
---

An index route and a catch-all beside it no longer both render at the index's path - the first declared wins, as for other siblings, so a catch-all declared before an index shadows it.
