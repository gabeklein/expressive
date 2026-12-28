---
"@expressive/dev": minor
---

A package can now show an app's pages its own way. `@expressive/dev/vite` exports the `Platform` type, which `expressive()`, `runBuild()` and the newly exported `runDev()` take. `@expressive/dev/client` and `@expressive/dev/render` are what generated code imports, to start the app and to render its pages at build. All are unstable, for packages rather than apps. An app needs no change.
