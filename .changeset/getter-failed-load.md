---
"@expressive/mvc": patch
---

A getter which has had no value yet throws its error to every read, until it computes. Only the first read got it: later ones got `undefined`, and a failed load read through a getter was reported as uncaught instead of reaching `catch()`. The same goes for a computed `set(self => ...)` field.
