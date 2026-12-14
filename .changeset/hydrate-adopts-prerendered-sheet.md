---
"@expressive/jsx": patch
"@expressive/dom": patch
---

`hydrate()` adopts the sheet `renderToString()` emitted instead of restyling the page: no class rewrites, no second copy of its rules, and later rules still insert in cascade order. Hashed rule names no longer depend on how a host serializes declarations, and `renderToString()`'s `css` prefixes each rule with a `/*depth,ordinal*/` comment that hydration reads.
