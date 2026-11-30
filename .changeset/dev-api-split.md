---
"@expressive/dev": minor
---

A module in `api/` serves verbs or calls, not both. Exporting verbs (or a `default`) beside calls fails dev and the build, naming where the verbs go, and so do calls in an `index.ts`. A call file beside a folder of the same name, like `api/(account).ts` beside `api/account/`, now belongs to that folder: the folder's gates run before its calls, and the folder's `index.ts` serves the verbs at the shared path. A call named like a route in that folder fails the build. The client may import nothing from a verb module, its `Error` subclasses included.
