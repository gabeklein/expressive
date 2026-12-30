---
"@expressive/rpc": minor
---

A class exported to the client is recognized when its base comes through a path alias, a re-export or `export *` in your own modules. Before, a base behind an alias was taken for an Error, so an entity extending it built and typechecked but had no `where` or `one` on the page, and one behind a re-export was refused. A base behind an alias that is not a class, or not an Error or remote class, now fails the build as one behind a relative path does.
