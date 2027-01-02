---
"@expressive/orm": patch
---

A `date` column refuses a day the calendar doesn't have. `2027-02-30` was stored as March 2 by every `date` type, and `2027-13-01` as the next January by `date({ datatype: "date" })`; both now throw as any other bad date does, and a page's request is refused as `invalid`.
