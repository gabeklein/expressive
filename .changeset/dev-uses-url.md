---
"@expressive/dev": minor
---

Routing comes from `@expressive/url`, which replaces `@expressive/router`. An app on this version must not keep importing `@expressive/router`: the two copies do not share context, so a `Link` or `Route` from the old one does not see dev's router.
