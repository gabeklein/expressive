---
"@expressive/sql": minor
---

`sync(true, true)` on SQLite refuses to make a timestamp column a calendar day or a time of day while it holds values, and an epoch column of another declared type ISO text - each was copied as text, which read as an invalid date. An instant's day depends on the time zone, so write the days as `YYYY-MM-DD` first.
