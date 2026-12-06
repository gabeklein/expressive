---
"@expressive/mvc": patch
---

Destroying a Model before it activates also releases the child Models its fields built, instead of each warning that it was never activated. Models it holds but did not build are left alone.
