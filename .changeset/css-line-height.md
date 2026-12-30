---
"@expressive/jsx": minor
"@expressive/dom": minor
"@expressive/react": minor
"@expressive/web": minor
"@expressive/email": minor
---

`lineHeight` in a `Css` map takes px as a number: above 4 is px, so `lineHeight: 20` is `20px`. Up to 4 stays a ratio, as `1.5`. An inline `style` is unchanged.

Breaking: a number above 4 was a ratio. Write it as a string, `'6'`, to keep one.
