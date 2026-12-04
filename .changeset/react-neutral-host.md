---
"@expressive/react": patch
---

Style components from libraries built on `@expressive/jsx`: elements they create render through the styled runtime, so their function components and pieces get their own `style()` maps, while the app's own JSX is left alone. Without the styled runtime, a component is tracked only when it has a `style()` map or a caller's rules. A PascalCase field holding a function styles itself with `style(fn, …)`, as in dom, instead of taking its owner's `_Name` scope.
