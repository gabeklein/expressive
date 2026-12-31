---
"@expressive/inspect": minor
---

The relay and `/http` answer instances as rows, and a wrong name is an error:

- `find`, `roots`, `instances` and `orphans` answer `models()` rows - id, type, keys. Before, they sent every value of each instance, and ran getters.
- `call` takes owner paths, as `get` and `set` do: `["call", "Sidebar.control.reset"]`. It no longer runs a getter to find that it is not a method.
- `site` starts at the class's own constructor and leaves out `node_modules` frames, so it names an app file. Before, it held library frames only.
- `get` and `set` throw for a key the instance does not have, in process too. `set` created a stray property before, and `get` returned `undefined` as for an uncomputed getter.
- Over the relay and `/http`, `get` and `find` of an unknown instance answer an error instead of `null`. In process and on the bridge they still return `undefined`.
