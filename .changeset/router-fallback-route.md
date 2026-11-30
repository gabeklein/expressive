---
"@expressive/jsx": patch
"@expressive/router": patch
---

A Route rendered in its parent Route's `catch` or loading fallback no longer counts as that parent's child. A fallback holding `<Route to="*">` over a throwing `none` sibling used to re-render forever; the fallback Route still matches against the parent's path, so its page renders.

A redirect thrown after a page suspends during a held navigation keeps the current screen when a provide-only `<Component for>` wraps the page.
