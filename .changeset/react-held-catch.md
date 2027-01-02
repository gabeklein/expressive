---
"@expressive/react": patch
"@expressive/url": patch
---

Show new content after an error whose `catch()` is still pending. New children or props, a change to a field `render()` read, and a Route's navigation each render again rather than keeping the error on screen. Content which fails again there keeps what `catch()` showed, without calling it again until a Route navigates.
