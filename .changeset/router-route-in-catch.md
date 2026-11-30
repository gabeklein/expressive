---
"@expressive/router": patch
---

A `Route` rendered in its parent Route's `catch` fallback - a catch-all `to="*"`, or a scope holding a `none` Route - no longer freezes the page. It matches against the parent's base as before, but stays out of the parent's child routes while the error recovers.
