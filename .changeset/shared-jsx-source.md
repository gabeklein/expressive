---
"@expressive/dev": patch
"@expressive/web": patch
---

An app compiles JSX source from another package, such as a monorepo's shared components, where that package doesn't install `@expressive/web` or `@expressive/mvc`. Under pnpm's and Bun's isolated installs it failed to resolve `@expressive/web/jsx-runtime`. Every package the app bundles now shares the app's own copy of each, one with another version installed too.
