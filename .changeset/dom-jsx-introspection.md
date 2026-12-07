---
"@expressive/dom": patch
---

`@expressive/dom/jsx-runtime` re-exports `childrenOf`, `isElement`, `propsOf` and `typeOf`, so a dom app can read its elements without depending on `@expressive/jsx` directly. They moved there from `@expressive/mvc/jsx-runtime` in mvc 0.98.
