---
"@expressive/steps": patch
---

Fix `then.abort()` after `then.stop()` undoing nothing while a step settles. It now unwinds the run with status `aborted`, as does a cleanup calling `then.abort()` when the instance is destroyed. `then.stop()` after `then.abort()` no longer turns the rejection into a `Steps.Stopped`, and a second `stop()` or `abort()` no longer replaces the first one's reason.
