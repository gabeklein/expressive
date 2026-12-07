---
"@expressive/mvc": minor
---

A custom `def()` getter receives `read` as its second argument - the default read, which suspends until the field is assigned and rejects with the destroy cause. Lets a getter run side effects, then defer to mvc's suspense.
