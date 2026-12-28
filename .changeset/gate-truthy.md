---
"@expressive/rpc": minor
"@expressive/dev": minor
---

A function gate passes only by returning something truthy.

- Breaking: a gate that returns nothing, `null`, `false`, `0` or `""` now refuses with a 403, where it used to pass. End it with `return true`, or return its Model: `export default () => Session.new()`. The server logs a warning the first time a gate returns nothing.
- A gate that returns an `Error` refuses with it, as if thrown.
- Breaking: a fetch handler a gate returns must return a `Response` - anything else is a logged 500, where it used to pass.
- A gate that called `next()` may still return nothing to pass the reply on. Returning anything else falsy withholds that reply.
- Nothing below a gate runs once it calls `send()`, awaited or not.
