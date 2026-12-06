---
"@expressive/router": minor
---

`NavLinks` lists routes declared after it on its first render, so a sidebar ahead of the page is complete in server-rendered and prerendered HTML instead of an empty list. A scope with content of its own is always listed as a link.

`Group` receives `active`.

Breaking: `Item` and `Group` receive the route's `path`, `label` and `meta` as props instead of a live `route` - read `props.path` where overrides read `props.route.path`. Whether a route lists as a page link or a group, and whether it is skipped, follows its JSX props and a `render()` override, as matching does, and no longer changes with class fields or values assigned at runtime; pass `as` as a prop or override `render()` instead of assigning `as` in a field or `new()`. Routes with a function `redirect` are now listed; `none` and string redirects are skipped, and now `:param` routes (with their children) and catch-alls, which listed as literal paths like `/blog/:slug`. `branch()` is now private.
