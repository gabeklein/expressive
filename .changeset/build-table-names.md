---
"@expressive/dev": minor
"@expressive/rpc": minor
---

A server build keeps class names, whichever minifier it uses, so an entity's table no longer changes with the bundle. The bundler renamed a class whose name was taken, by another class or by a global any file uses: one `new Event("x")` moved `class Event` from table `event` to a new, empty `event$1`.

**Before upgrading a deployed app**, look in its database for tables with a `$` in the name, or short random names if you minify the server. The new build goes back to the plain name, so rows in those tables must be moved:

- Stop writes, and back the database up.
- If there is no plain table, or it is empty and nothing refers to it, drop it and rename the other: `ALTER TABLE "event$1" RENAME TO "event"`. Foreign keys to the renamed table follow it.
- If both hold rows, copy them across by column, settling any id found in both: `INSERT INTO "event" ("id", "name") SELECT "id", "name" FROM "event$1"`. Point foreign keys to `event$1` at `event` before dropping it. On Postgres, set an incrementing id's sequence past the highest id.
