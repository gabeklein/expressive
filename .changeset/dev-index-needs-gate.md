---
"@expressive/dev": minor
"@expressive/web": minor
---

An `index.ts` in `api/` needs a gate, its `default`. Without pages, one that has none fails the build, and dev refuses its folder's requests. With pages it may hold calls or classes for them instead, so only one with neither fails. A gate exported under another name, `gate` or `defualt`, guarded nothing and said nothing.

Move helpers in an `index.ts` to another file, or give the folder a gate.
