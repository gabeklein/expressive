---
"@expressive/dev": minor
"@expressive/url": patch
---

A route module whose class extends `Route` from `@expressive/url` fails generation, naming the file and the import to change. It used to render as a plain component: its `Layout` and other hooks never ran, and it did not frame the routes below. A page may still use that `Route` in what it renders.
