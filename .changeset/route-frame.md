---
"@expressive/dev": minor
"@expressive/web": minor
"@expressive/mdx": minor
---

A Route's `Layout` hook is now `Frame`: it wraps what the route shows, up to the whole document at the root. Rename the method, and its `_Layout` styles to `_Frame`:

```diff
- Layout({ children }) {
+ Frame({ children }) {
```

- `Prose` and `Docs` from `@expressive/mdx` renamed theirs too.
- A Route file still declaring `Layout` fails generation, naming the file.
- A component of your own named `Frame` on an `Mdx` route is now its frame - rename it.
