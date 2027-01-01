---
"@expressive/dev": patch
---

In dev, a server file added after another already imports it - or deleted and made again, as an `index.ts` its folder is imported by - is found at once. Calls and routes importing it kept failing with "Failed to load url" until that other file was edited.

Editing an entity shared with pages no longer logs "already has assigned connection" for the others its connection binds.
