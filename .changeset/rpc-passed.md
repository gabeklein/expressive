---
"@expressive/rpc": minor
"@expressive/dev": patch
---

A remote class's static `serve` gets a second argument, `passed(Other)` - whether the request already passed every gate before another class a call serves, for a request that names more than its own class. True for a class beside the call in its module; otherwise false for a class not served at one address, behind a gate the call is not behind, or below a path param the call's folder does not share. It runs no gate.

In dev, a file or folder in `api/` named with `"`, `:`, `*`, `#`, `?`, `%` or `\` fails generation, as a route name already did.

In dev, a route module may build a `Query` on a server module's class at module scope, and one reading that class's statics as it loads fails naming the static.
