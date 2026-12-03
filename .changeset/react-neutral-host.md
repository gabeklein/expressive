---
"@expressive/react": patch
---

Style components from libraries built on `@expressive/jsx`: elements they create now render through the styled runtime, so their function components and pieces get their own `style()` maps. A PascalCase field holding a function styles itself with `style(fn, …)`, as in dom, instead of taking its owner's `_Name` scope.
