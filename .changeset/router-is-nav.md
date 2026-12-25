---
"@expressive/nav": minor
"@expressive/dev": minor
---

`@expressive/router` is now `@expressive/nav`. Exports are unchanged: replace the dependency, and import from `@expressive/nav` wherever you imported from `@expressive/router`. The old package gets no further releases.

`@expressive/dev` depends on `@expressive/nav`. An app on this version must not keep importing `@expressive/router`: the two copies do not share context, so a `Link` or `Route` from the old one does not see dev's router.
