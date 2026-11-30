---
"@expressive/mvc": patch
---

A bare `<Component for={instance}>` no longer types a provided Component's own members (`render`, `fallback`, …) as attributes - `fallback` and `catch` type as the provider's own, and `render` is rejected.
