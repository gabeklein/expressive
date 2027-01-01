---
"@expressive/url": minor
"@expressive/web": minor
"@expressive/mdx": patch
---

`NavLinks` puts each entry in an `<li>`, with the pages below it in the same one. Links sat straight in the `<ul>`, and a nested `<ul>` did too, which is invalid HTML.

`Item` now gets the list of pages below it as `children`, as `Group` does. **Breaking**

- An `Item` override renders `children`, or the pages below a page are hidden.
- An `Item` or `Group` override puts its content in an `<li>` itself, as before, if its `List` is a `<ul>`.
- A `List` override which is no list, such as a `<nav>`, overrides `Item` and `Group` too, without `<li>`.
- CSS for `ul > a` or `ul > ul` no longer matches.
