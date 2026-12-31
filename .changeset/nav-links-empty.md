---
"@expressive/url": patch
"@expressive/web": patch
---

`NavLinks` renders no empty list under a section whose routes it leaves out, nor a group with nothing to list, and shows `/` for a page at the root without a label, whose link was empty.
