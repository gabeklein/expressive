---
"@expressive/dev": minor
---

A package can now show an app's pages its own way. `@expressive/dev/vite` exports the `Platform` type, which `expressive()`, `runBuild()` and the newly exported `runDev()` take. `@expressive/dev/client` and `@expressive/dev/render` are the browser's half, which generated code imports. All are unstable, for packages rather than apps. An app needs no change.
