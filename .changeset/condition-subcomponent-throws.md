---
'@expressive/jsx': patch
---

A `_Name` subcomponent key in a `:state`, `@media` or `$named` condition body at the top of a map now throws on render, like one nested in a rule, instead of registering as a rule.
