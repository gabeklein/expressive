---
"@expressive/jsx": patch
"@expressive/dom": patch
"@expressive/react": patch
---

A `style()` rule the browser can't parse is skipped, as in a stylesheet, where it threw out of render. That covers another browser's vendor selectors, such as `'::-moz-range-thumb'` in Chrome. One without a vendor prefix, likely a typo, warns in the console.
