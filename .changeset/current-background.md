---
"@expressive/rpc": minor
---

`Current.get().background(task)` keeps the request's scope and the host open until a promise already started settles, in calls, gates and routes. `ctx.waitUntil` now keeps the scope open too; before, only the host.
