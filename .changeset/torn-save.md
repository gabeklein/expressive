---
"@expressive/rpc": patch
"@expressive/dev": patch
---

Keep dev safe while a file is being saved, as a save may empty or move a file before writing it. A Model in an emptied file no longer starts over, and routes importing it no longer fail: dev waits for its text, and after 100ms fails with an error naming it - write `export {}` to leave a file with no code. Calls no longer pass a gate being saved - an `api/` index or a `_` module. An empty one refuses its calls, and fails a build; delete the file for no gate.
