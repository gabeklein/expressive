---
"@expressive/orm": minor
---

Two classes whose keys or names come to the same table, such as `Ta` and `ta`, throw as the second is bound or first used. They shared the table silently, each reading the other's rows - mostly on a minified page, whose class names are one or two letters. Bind them by different keys, `Memory.new({ User, Post })`, or set `static table` on one to share it on purpose.
