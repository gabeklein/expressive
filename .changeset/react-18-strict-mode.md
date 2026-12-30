---
"@expressive/react": patch
---

Fix Components destroyed while on screen under `StrictMode` in development. React 18 did it right after mounting, so an instance ignored new props and its effects stopped; React 19 did it when content suspended again and then came back. On React 16-18, garbage collection of the discarded half of a double render could also destroy a mounted instance. Under `StrictMode` in development, an unmounted instance is now destroyed a microtask later; elsewhere it is still destroyed at once.

A Component in JSX also type-checks with `@types/react` 18, taking the `refs` it requires from React's own types.
