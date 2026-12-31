---
"@expressive/dev": minor
"@expressive/web": minor
---

`handle` gets `settle(reply)`: it sends the reply at once, and resolves when its body has ended and all work handed over has settled. A session on its own client then stays open for it, `db.session(() => settle(next()), client)`, and the client can be released after.
