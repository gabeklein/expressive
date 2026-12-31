---
"@expressive/inspect": minor
---

Answers over the relay and `/http` are bounded, and a wrong name is an error:

- `find`, `roots`, `instances` and `orphans` answer `models()` rows - id, type, keys. Before, they sent every value with no size limit, and ran getters.
- `call` takes owner paths, as `get` and `set` do: `["call", "Sidebar.control.reset"]`.
- `site` starts at the class's own constructor and leaves out `node_modules` frames, so it names an app file. Before, it held library frames only.
- `get` and `set` throw for a key the instance does not have, in process too. `set` created a stray property before, and `get` returned `undefined` as for an uncomputed getter.
- Over the relay and `/http`, `get` and `find` of an unknown instance answer an error instead of `null`. In process and on the bridge they still return `undefined`.
