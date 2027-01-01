---
"@expressive/rpc": patch
"@expressive/dev": patch
---

Keep dev safe while a file is being saved, as a save empties a file before writing it. A Model in an emptied file no longer starts over, and routes importing it no longer fail. An emptied gate - an `api/` index under `rpc()`, or a `_` module - no longer lets calls through: an empty one refuses them, and fails a build. Delete the file for no gate.
