---
"@expressive/dev": patch
---

A call to an `api/` module saved a moment ago no longer runs the previous version or answers 404 for a function the save added - the dev server drops the stale module as soon as the file changes, before Vite finishes handling the save.
