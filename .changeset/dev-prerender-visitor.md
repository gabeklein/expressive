---
"@expressive/dev": minor
---

Prerendering leaves a page to the browser when its render calls `fetch()` or touches `localStorage` or `sessionStorage`, as it does for `api/` calls. The request is not sent at build, and a page that reads its visitor - a session-aware header, guarded with `typeof` or not - no longer bakes the signed-out version for everyone. The build summary counts these pages as reading the visitor. `paths()` may still fetch.
