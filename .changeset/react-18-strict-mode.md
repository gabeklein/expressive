---
"@expressive/react": patch
---

Fix Components under `StrictMode` before React 19. On React 18 development builds, the effect replay destroyed each instance right after mounting, so it ignored new props and its effects stopped. On React 16-18, garbage collection of the discarded half of a double render could also destroy a mounted instance. A Component in JSX also type-checks with `@types/react` 18, taking the `refs` it requires from React's own types.
