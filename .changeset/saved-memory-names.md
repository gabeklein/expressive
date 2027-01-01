---
"@expressive/orm": minor
---

**Breaking:** a `Memory` that saves its rows - a file, an IndexedDB database or an adapter - refuses a class with neither a key nor `static table`. It named the class's table after the class, and a minified page renames its classes, so after the next build it read an empty table. Bind by key: `Memory.new({ Note }, "notes")` in place of `Memory.new([Note], "notes")`.

A class that was not minified keeps its rows, as `{ Note }` names the same table, `note`. Rows a released minified page already saved stay in the store under the old short name, such as `hh`, and are not moved. To keep them, look the name up in the browser's IndexedDB while that release is live, and give the class that `static table`.
