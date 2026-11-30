---
"@expressive/jsx": patch
"@expressive/router": patch
---

A Route rendered in its parent Route's `catch` or loading fallback no longer counts as that parent's child. A fallback holding `<Route to="*">` over a throwing or suspending `none` sibling used to re-render forever; the fallback Route still matches against the parent's path, so its page renders.

A redirect thrown after a page suspends during a held navigation keeps the current screen when a function wrapper, a `<Component for>` or an `as` layout sits between the Route and the page - each blanked it before.
