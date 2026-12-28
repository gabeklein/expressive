---
"@expressive/dev": minor
---

A package can now show an app's pages its own way. `@expressive/dev/command` exports `Platform`, a Model holding the package's options, its Vite plugins, what it sends for a page and what it does with a finished build, and `Dev`, the `expressive dev` command, which takes it by `Dev.for()`. `expressive()` takes a `Platform` class in a hand-written Vite config. `@expressive/dev/client` and `@expressive/dev/render` are what generated code imports. All are unstable, for packages rather than apps. `expressive()` now returns an array of plugins: use it in `plugins` as before, and read the host's `api` from its first entry. An app needs no other change.

`expressive()` in a project's own Vite config now gives way to the host `expressive dev` adds, where both ran before.

Requires Vite 8.3, up from 8.0. After `expressive dev` restarts on a Vite config change, it no longer loads that config again for every edit to a route.
