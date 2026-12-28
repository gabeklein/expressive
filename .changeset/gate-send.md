---
"@expressive/rpc": patch
---

Nothing below a gate runs once it calls `send()`, awaited or not. A gate that sent a refusal without awaiting it replied with it, but the route or call below could still run. `next()` after `send()` throws.
