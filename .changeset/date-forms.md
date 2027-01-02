---
"@expressive/orm": patch
---

A `date` column refuses a day the calendar doesn't have in the looser numeric forms too - `2027-2-30`, `2027/02/30`, or with a space in front - which were stored as March 2. `date({ datatype: "date" })` keeps a year below 100, such as `0050-01-02`, which was stored as 1950, and takes `2027-02` or `2027` as its first day, which west of UTC was stored as the day before.
