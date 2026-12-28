---
"@expressive/dev": patch
---

In dev, a file or folder in `api/` named with `"`, `:`, `*`, `#`, `?`, `%` or `\` fails generation, as a route name already did.

In dev, a route module may build a `Query` on a server module's class at module scope, and one reading that class's statics as it loads fails naming the static.
