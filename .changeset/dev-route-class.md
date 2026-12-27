---
"@expressive/dev": minor
"@expressive/url": patch
---

A route module whose class extends `Route` from `@expressive/url` fails generation, naming the file and the import to change. It used to render as a plain component, without its hooks or the routes below. A page may still use that `Route` in what it renders.
