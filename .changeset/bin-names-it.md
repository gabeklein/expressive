---
"@expressive/cli": patch
---

`main` calls a command what its package's `bin` does, in help, usage errors and the `bin` it looks for in a `peer`. A bundler renames classes, so a built `Sync` could be `sync$1` or `t`. Without a `bin` entry for the script, the class still names it.
