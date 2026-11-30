---
'@expressive/mvc': minor
---

A computed `set((self) => ...)` that returns a Promise or other thenable now throws a TypeError instead of storing the Promise as its value - on first read, or reported to `catch` as `getter` on a later run. Load async data with a factory `set(() => ...)`, or assign a placeholder from an async effect when it should reload as fields change.
