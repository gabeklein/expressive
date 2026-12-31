---
"@expressive/rpc": minor
"@expressive/dev": minor
"@expressive/web": minor
---

Security: a gate which returns anything but nothing, a `Response` or a fetch handler refuses the request, with a logged 500 naming its module or the path it guards. `return false` let it in, silently.

Throw to refuse. Return nothing to pass: `() => void Session.new()`, or `() => { Session.new(); }`, not `() => Session.new()`. `route()` in `@expressive/rpc/http` reports others as a type error.
