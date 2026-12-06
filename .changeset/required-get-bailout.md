---
"@expressive/mvc": patch
---

A required `get` that finds nothing now fails the activation that's waiting on it. The activating ancestor is destroyed, its cleanups run, and then the error is thrown. If no ancestor is still activating, the child itself is destroyed.
