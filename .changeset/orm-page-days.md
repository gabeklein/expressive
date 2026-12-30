---
"@expressive/orm": minor
---

A `date({ datatype: "date" })` column keeps its day on a page in another time zone than the server. An entity class imported from a server module sent it as the instant of the server's midnight, so a page west of the server showed the day before, and a day picked east of it was stored as the day before. Reads, writes, filters, `Query` and entities a function returns now carry the day as `YYYY-MM-DD`, read as local midnight on each side, as `Remote` already did.

`toJSON()` of an entity gives such a column as `YYYY-MM-DD` instead of a Date - on a page too, so a server function given an entity gets the day as a string.
