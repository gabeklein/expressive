---
"@expressive/orm": minor
"@expressive/sql": minor
"@expressive/postgres": minor
---

Security: `one()` throws when its filter holds `undefined`, on a class, a list and a page, a list's own filter and a relation's fields included. It dropped the condition, so `User.one({ email: undefined })` gave the newest user - someone else's account, in a sign-in or password reset.

Leave out a condition which doesn't apply. `where`, `query` and `count` still drop `undefined`.
