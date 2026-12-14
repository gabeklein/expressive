---
"@expressive/jsx": patch
"@expressive/dom": patch
---

`renderToString()`'s `css` prefixes each rule with a `/*depth,ordinal*/` comment, and its hashed class names change value - they no longer depend on how a host serializes declarations. `hydrate()` adopts that sheet instead of restyling the page: no class rewrites, no second copy of its rules, and later rules still insert in cascade order.
