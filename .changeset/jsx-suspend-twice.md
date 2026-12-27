---
"@expressive/jsx": patch
---

A transition holds the current screen until new content which suspends more than once, such as a page that loads and then waits for data, has rendered, unless that content has a `fallback` to show. It could show the new page around content still missing. Moving on to a different element while the first still waits no longer leaves the screen stuck.
