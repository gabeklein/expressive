---
"@expressive/mvc": minor
---

A cleanup returned from a `set(value, callback)` or `ref(callback)` callback also runs when the instance is destroyed, with `null` - it ran only on the next assignment, so a debounce timer outlived its owner. Its parameter is now typed `T | null` for `set`. Effects created in the callback stop then too. A `set` callback no longer runs for a write after destroy, and a cleanup which writes its own field runs once.

An effect created in `new()` or such a callback gets `null` in its cleanup when the instance is destroyed, as any other - `new()` ones got `false`.
