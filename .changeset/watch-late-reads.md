---
"@expressive/mvc": patch
---

Fix function components using `Model.get()` rendering for fields only their first render read, or missing an update made before React rendered the previous one. A subscription now follows the fields the latest render read, and keeps the earlier ones until then.
