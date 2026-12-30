---
"@expressive/web": minor
---

`<img src="./harbor.jpg" />`, or `![](./harbor.jpg)` in MDX, builds the image beside its module: `width` and `height`, lazy loading, and with `sharp` installed, WebP copies at several widths and a blurred preview in the HTML. Props on the element win. A `src` that starts with `/`, is a URL or is an expression is left as written.

A relative literal `src` was passed to the page as written, and now fails where it names no file.
