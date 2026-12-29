---
'@expressive/mvc': minor
---

`def(this)`, called in a constructor, keeps the instructions declared so far when a subclass redeclares their fields. A plain value becomes the instruction's starting value; a replacing instruction defines the field while the claimed one receives its values through `set`. `def(factory, { overridden })` discards, yields to or rejects an override.

Without `def(this)` a subclass field still replaces an instruction.
