---
"@expressive/router": minor
---

`NavLinks` lists routes declared after it on its first render, so a sidebar ahead of the page is complete in server-rendered and prerendered HTML instead of an empty list. A scope with content of its own is always listed as a link.

`Group` receives `active`.

Breaking: `Item` and `Group` receive `route` as a `NavLinks.Entry` (`path`, `label`, `meta`) instead of a live `Route` - annotate overrides with `route: NavLinks.Entry`. Routes with a function `redirect` are now listed; only `none` and string redirects are skipped. `branch()` is now private.
