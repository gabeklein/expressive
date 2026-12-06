---
"@expressive/mvc": minor
"@expressive/cli": patch
---

Models held in a parent's fields now start after the parent's constructor args, before its `new()`. A child's `new()` sees the props and values its parent was given, and a parent whose args throw never starts its children. A function arg - and Component's `is` - sees field children set up, with their fields and instructions in place, but not yet started: their `new()`, `ready` handlers and effects run after it. An async arg holds field children's `ready` handlers and effects until it settles. In `@expressive/cli`, a command's field Models start once argv has filled the whole path.
