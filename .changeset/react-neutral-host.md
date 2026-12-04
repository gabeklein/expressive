---
"@expressive/react": patch
---

Style components from libraries built on `@expressive/jsx`: elements they create render through the styled runtime, so their function components and pieces get their own `style()` maps, while the app's own JSX is left alone. Without the styled runtime, the app's own elements render as written, and a component is tracked when it has a `style()` map, a caller's rules, or writes library JSX. A PascalCase field holding a function styles itself with `style(fn, …)`, as in dom, instead of taking its owner's `_Name` scope; a function assigned over a method subcomponent does too, so the owner's `_Name` rule no longer reaches it.
