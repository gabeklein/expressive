---
"@expressive/dev": minor
"@expressive/rpc": minor
---

A server build keeps class names, whichever minifier it uses, so an entity's table no longer changes with the bundle. The bundler renamed a class whose name was taken, by another class or by a global any file uses: one `new Event("x")` moved `class Event` from table `event` to a new, empty `event$1`.

**Before upgrading a deployed app**, look in its database for tables with a `$` in the name, or short random names if you minify the server. The new build goes back to the plain name, so rows in those tables must be moved:

- Stop writes, and back the database up.
- If there is no plain table, or it is empty and nothing refers to it, drop it and rename the other: `ALTER TABLE "event$1" RENAME TO "event"`. Foreign keys to the renamed table follow it.
- If both hold rows, keep the one that other tables' foreign keys refer to, and copy the other's rows into it by column. An id found in both is two different rows: give one a new id, and change what refers to it. Then drop the emptied table, and rename the kept one if it isn't the plain one. On Postgres, set an incrementing id's sequence past the highest id.

Vite's own minifier is now used for the server when `build.minify` is `"esbuild"` or `"terser"`, as those rename classes. The client keeps your choice.
