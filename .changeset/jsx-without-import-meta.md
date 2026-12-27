---
'@expressive/jsx': patch
---

Fix `Cannot use 'import.meta' outside a module` where a bundler evaluates packages as scripts, as CodeSandbox does. The duplicate-copy warning now identifies a copy by its stack frame.
