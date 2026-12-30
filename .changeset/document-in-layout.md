---
"@expressive/web": minor
"@expressive/dev": minor
"@expressive/dom": minor
"@expressive/jsx": patch
---

The root route's `Layout` can return the whole document - `<html>`, `<head>` and `<body>` around `{children}` - in place of an `index.html`.

- Every page opens in it, prerendered or not. In the browser its attributes and head tags stay live, as `<html lang={this.locale}>`.
- `<script src="./theme.ts">` in its head is bundled on its own and runs before the first paint, or after parsing with `type="module"`.
- `@expressive/dom`: `<html>`, `<head>` and `<body>` rendered below a container now stand for the document's own, where they made stray elements. `renderToString` takes `shell`, returning what they say.
- `@expressive/dev`: `Platform.page` is handed `document`, and `Built` has one, rendering what surrounds every page through the platform's `/render`.
