---
"@expressive/mvc": patch
---

A bare `<Component for={instance}>` no longer types a provided Component's own members (`render`, `fallback`, …) as attributes - `fallback` and `catch` type as the provider's own, and `render` is rejected.

A bare `<Component for={x}>` now requires children, so a self-closing `<Component for={x} />` is a type error. The provider only renders its children, never `x` - render an instance as `{x}`.
