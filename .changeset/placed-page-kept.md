---
"@expressive/dev": patch
"@expressive/web": patch
---

A page a `Layout` places with `<Route to="name" />` is no longer rebuilt, losing what was typed in it, when a conditional element ahead of it appears or goes.
