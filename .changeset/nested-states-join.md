---
"@expressive/jsx": patch
"@expressive/dom": patch
---

A rule under two nested states of one element, as `':hover': { ':focus': { _title } }`, applies when the element is in both. Before, it matched only across a component nested inside itself.
