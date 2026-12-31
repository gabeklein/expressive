---
"@expressive/mvc": patch
---

A cleanup returned from a `get(Type, true, callback)` callback runs when the instance holding the field is destroyed, not only when the match leaves, and runs once. A destroyed collector also stops watching: the callback no longer runs for later matches.
