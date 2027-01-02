---
"@expressive/dev": patch
---

In dev, when a file the server imports becomes a folder, requests are answered by the folder's `index` without waiting for the file watcher. A failed attempt to run edited code again is made again by the next request.
