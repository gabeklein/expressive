---
"@expressive/orm": patch
---

Throw each time a class whose fields can't be read is used, as with two on one column. Only the first use threw, and later ones went on without the rest of its fields.
