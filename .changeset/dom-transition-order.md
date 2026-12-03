---
"@expressive/dom": patch
---

Takes `@expressive/jsx`'s render fixes: a page leaving in a transition no longer renders against the next page's state, and content inside a component whose render failed waits for its `catch` to recover.
