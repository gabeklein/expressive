---
"@expressive/orm": minor
"@expressive/sql": minor
"@expressive/postgres": minor
---

An entity whose class name ends in `$` and a number, as a bundler leaves on a clash, throws instead of using a table of that name. Give it `static table`, or bind it by key: `Connection.new({ Event })`. An earlier build may have left rows in a table such as `event$1` - move them to the one you name. A class with no name, such as `export default class extends Type`, throws too.

On SQLite and Postgres, `sync` refuses table `event` while one such as `event$1` exists. Move its rows and drop it, rename it, or bind the class it belongs to.
