---
"@expressive/cli": patch
---

`expressive dev` starts in a project whose parent folder has other `@expressive` packages. It refused, as `"expressive dev" is a different class in each of @expressive/dev, @expressive/web`. Where packages disagree on a command, the one in the `node_modules` nearest the working directory now runs - also over the package whose `expressive` was started. Two that disagree in the same `node_modules` still fail.
