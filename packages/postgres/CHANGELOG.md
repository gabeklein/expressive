# @expressive/postgres

## 0.20.2

### Patch Changes

- Updated dependencies [[`5e2a159`](https://github.com/gabeklein/expressive/commit/5e2a159a7547666f618a8e7c16d64fd887d0e9fb), [`bfe3e21`](https://github.com/gabeklein/expressive/commit/bfe3e21f392d83fc80ea65be789608fc7659f43c), [`093ef3a`](https://github.com/gabeklein/expressive/commit/093ef3ab9df962e4d3152205d615a0e83438ea59), [`e5625f6`](https://github.com/gabeklein/expressive/commit/e5625f67e1c6a7a489692aebf8fcd1dbdefb6803), [`ed8b1f7`](https://github.com/gabeklein/expressive/commit/ed8b1f7f3322cccf0bd6081fb47f140fba114cc2), [`90be870`](https://github.com/gabeklein/expressive/commit/90be870700cc6f5a383bd7f97f40e707c56ef77a), [`c6c975b`](https://github.com/gabeklein/expressive/commit/c6c975b99053efb9f32b51bb838392e5451c3fa8)]:
  - @expressive/orm@0.34.0
  - @expressive/mvc@0.102.1
  - @expressive/sql@0.23.2

## 0.20.1

### Patch Changes

- Updated dependencies [[`2fa8d88`](https://github.com/gabeklein/expressive/commit/2fa8d885c307a76e6074b479adb71245c0a4d906), [`8130a31`](https://github.com/gabeklein/expressive/commit/8130a3175fc0b3ed004ce8c1d0b60f5e2017f984), [`c34052c`](https://github.com/gabeklein/expressive/commit/c34052c11d35fe71209baa97f447dc56d858c90a), [`07ceb7d`](https://github.com/gabeklein/expressive/commit/07ceb7d3d241f70563a495d4a7b1000e7a25d938)]:
  - @expressive/orm@0.33.0
  - @expressive/sql@0.23.1

## 0.20.0

### Minor Changes

- [#1098](https://github.com/gabeklein/expressive/pull/1098) [`e4b7981`](https://github.com/gabeklein/expressive/commit/e4b7981feaccedaf85fa46ab2909b8e4edfd4155) A `bigint` number past `Number.MAX_SAFE_INTEGER` either way throws `Value ... out of range for bigint.` before it reaches the database, in a write or a filter. JavaScript can't hold it exactly, and under Node a SQLite row holding one could no longer be read. Keep larger ids as `str`.

  On SQLite an integer past that limit throws for `numeric` and `decimal` too. `sync(true, true)` refuses to convert a column to `bigint`, or on SQLite to any integer, `numeric` or `decimal`, while a value is past it.

- [#1129](https://github.com/gabeklein/expressive/pull/1129) [`e1132c3`](https://github.com/gabeklein/expressive/commit/e1132c31e03cd06104aeb9ff50585e5997be5c14) A session given a client ends once its function settles, and a statement begun in it after that throws.

  Such work kept the client. Where a pool had lent it to another request by then, it read that request's rows, or every row between requests. Await everything inside the session, keep it open until handed-over work settles, or run that work in its own: `db.session(work, client)`. A transaction still open as the session ends rolls back before `session` resolves; a statement already sent finishes. Sessions without a client are unchanged.

- [#1075](https://github.com/gabeklein/expressive/pull/1075) [`de5bea3`](https://github.com/gabeklein/expressive/commit/de5bea35e2792011e612afa5741af6c46d8ff83c) Security: `one()` throws when its filter holds `undefined`, on a class, a list and a page, a list's own filter and a relation's fields included. It dropped the condition, so `User.one({ email: undefined })` gave the newest user - someone else's account, in a sign-in or password reset.

  Leave out a condition which doesn't apply. `where`, `query` and `count` still drop `undefined`.

- [#1086](https://github.com/gabeklein/expressive/pull/1086) [`7013aa5`](https://github.com/gabeklein/expressive/commit/7013aa5186e7f209318550d91b25973e219c4ce4) A client's delete of a row others still refer to is refused with the code `referenced` instead of `failed`, so a page can say why. It covers `Remote` and entity classes imported from a server module, on SQLite and Postgres.

  For an imported class this is a refusal like `denied`, answered without a server error, so it no longer appears in the server's log.

- [#1103](https://github.com/gabeklein/expressive/pull/1103) [`85bd618`](https://github.com/gabeklein/expressive/commit/85bd618dc31b847029b5c6ebaf75f9770b6fd7ce) A delete of a row others still refer to rejects with the same `code`, `referenced`, on the server as on a page - by id, filter, entity or `Query`, on SQLite and Postgres. The driver's error, which it used to throw, is now its `cause`: code matching `23503` or `FOREIGN KEY constraint failed` on a delete should check `code` instead.

- [#1053](https://github.com/gabeklein/expressive/pull/1053) [`fd5a9aa`](https://github.com/gabeklein/expressive/commit/fd5a9aa9b321821ebb832d3bd9d18a02cd8f87e7) A client's update or delete of a row outside the class's `write` filter is refused as `denied`, and its entity keeps its values and stays alive. Before, the row was left unchanged but the write resolved, so the entity showed the edit or was destroyed. Under a filter, an id with no row gets the same refusal, so a caller can't tell a row it may not write from one that doesn't exist - a repeated delete under a filter now rejects too.

- [#1070](https://github.com/gabeklein/expressive/pull/1070) [`b4b5571`](https://github.com/gabeklein/expressive/commit/b4b5571babc77e5d24922b3b7c896cb30ddc715b) A `read` or `write` rule may return a list of filters, allowing the rows any of them matches: `[{ owner: user }, { shared: true }]`. `true` in a list allows every row, and falsy entries are skipped. An update must leave the row inside the rule.

  Breaking for drivers: `Connection.select` may get `["", "OR", lists]`, matching rows that match all of any one list, and `joins` may hold a group of conditions. A driver that ignores an op it doesn't know would return rows outside the rule - throw instead.

- [#1068](https://github.com/gabeklein/expressive/pull/1068) [`3eb282b`](https://github.com/gabeklein/expressive/commit/3eb282b0738bced6c582601d59801a54f5c181ae) `Type.insert` on a page resolves the stored row, frozen, as its type says and a server does - it used to resolve an entity, whose relations read as entities where the type gave an id. For the entity, insert through a list: `Note.where({ owner }).insert({ text })`.

  A page's writes and filters take a row as a relation, as a server does: `Note.insert({ author: await Author.insert({ name }) })`.

- [#1095](https://github.com/gabeklein/expressive/pull/1095) [`e9cb07e`](https://github.com/gabeklein/expressive/commit/e9cb07eb781eac4ce6f8b9681afe7c7d202db5af) `sync(true, true)` refuses to convert a column while a value would lose something, reporting how many rows - it truncated text to a shorter `varchar`, rounded numbers and dropped a timestamp's time, and reported success. A value Postgres can't cast is reported with the column. `timestamp` and `timestamptz` convert in UTC, as fields read them, rather than in the session's time zone; no other type gains or loses one. A `real` or `double` converts by its shortest decimal, so `0.1` stays `0.1`.

- [#1138](https://github.com/gabeklein/expressive/pull/1138) [`bef6b9b`](https://github.com/gabeklein/expressive/commit/bef6b9b79864ecce9599ca926c51e1ee167c774a) An entity whose class name ends in `$` and a number, as a bundler leaves on a clash, throws instead of using a table of that name. Give it `static table`, or bind it by key: `Connection.new({ Event })`. An earlier build may have left rows in a table such as `event$1` - move them to the one you name. A class with no name, such as `export default class extends Type`, throws too.

  On SQLite and Postgres, `sync` refuses table `event` while one such as `event$1` exists. Move its rows and drop it, rename it, or bind the class it belongs to.

- [#1057](https://github.com/gabeklein/expressive/pull/1057) [`19ed0c3`](https://github.com/gabeklein/expressive/commit/19ed0c370536dcc21506eb12ffd4c034c5a3e2f4) `sync` adds `unique` to a column that already exists, where it was ignored. Repeated values are reported with the count of extra rows and nothing changes, `force` included - awaiting that connection throws until they are resolved. It throws too where a partial index alone makes the column unique - remove `unique` from the field to keep that rule, or create a full unique index - and where Postgres can't hold the constraint - a foreign table, or one partitioned by another column. `sync(false)` throws for a missing `unique`.

### Patch Changes

- [#1094](https://github.com/gabeklein/expressive/pull/1094) [`62b9c18`](https://github.com/gabeklein/expressive/commit/62b9c18bb6ad154be95a7f96f43318ae76fe7f9c) Prepare connections and `Type.on` hooks for a dev server which replaces them on an edit: a replaced connection frees its classes and closes its handle, an open transaction on it fails and rolls back, rows of `Memory`, in-memory SQLite and in-memory PGlite pass to the one taking its place, and hooks registered by a module can be removed when it runs again.

- [#1050](https://github.com/gabeklein/expressive/pull/1050) [`8246fc6`](https://github.com/gabeklein/expressive/commit/8246fc676586b8d5a96120f20125135befb3dfb8) A page's update, delete or upsert held to a `write` rule's filter carries the filter in the write itself. Before, the row was checked first and written by id after, so one that left the rule in between - given to another owner, say - was still written. It is now left alone, and the write refused as `denied`.

  A driver without `prepare` refuses such a write as `failed`.

- [#1128](https://github.com/gabeklein/expressive/pull/1128) [`c3503d6`](https://github.com/gabeklein/expressive/commit/c3503d66f1fad89969b49c2daf332bc94e558baa) A query runs in the transaction and session it was made in.

  - `db.session(() => User.query(), client)` ran on the connection's own client instead of `client`. It did wherever `fn` returned a query rather than awaiting it.
  - On Bun, a transaction hung for good at `count()`, or where its async function returned a query after awaiting something else.
  - A query made in a session with a client, and first awaited after it ended, throws. It ran on the connection's own client.

- [#1055](https://github.com/gabeklein/expressive/pull/1055) [`58b5eb1`](https://github.com/gabeklein/expressive/commit/58b5eb1ffc1c5e0d87b40d6d57fa0fb332843635) `raw.list([])` works against a column of any type on Postgres - `IN` matches nothing and `NOT IN` everything. It failed on all but text.

- [#1065](https://github.com/gabeklein/expressive/pull/1065) [`602175b`](https://github.com/gabeklein/expressive/commit/602175b460b4f2b9474cb2134c11e97d08e603a5) `sync` adds a missing `unique` column on SQLite, where it was reported as impossible. One with a `fallback` is still reported, as on Postgres - every existing row would share it. `sync(true, true)` reports `unique` values on Postgres, and `id` values on both, that repeat once their column's type is converted, where it failed with the raw constraint error.

  Where two classes share a table on SQLite, a column both declare is added once, and a forced rebuild for one no longer drops a column the other adds - unless both need a rebuild.

- Updated dependencies [[`6665fc1`](https://github.com/gabeklein/expressive/commit/6665fc1dec72399307bb525b2c41c1b666ff4ce6), [`e4b7981`](https://github.com/gabeklein/expressive/commit/e4b7981feaccedaf85fa46ab2909b8e4edfd4155), [`f8b9eb3`](https://github.com/gabeklein/expressive/commit/f8b9eb32226a0856019abe36bf3c94d786dada11), [`cae7507`](https://github.com/gabeklein/expressive/commit/cae7507e5410c660a7ec0ba62dd6ce59931055d1), [`63d315a`](https://github.com/gabeklein/expressive/commit/63d315ab70fe86b34717971b260a8c8ff8aa7277), [`62b9c18`](https://github.com/gabeklein/expressive/commit/62b9c18bb6ad154be95a7f96f43318ae76fe7f9c), [`aaef3bf`](https://github.com/gabeklein/expressive/commit/aaef3bf2c181af5bae71f63f8f61395c0b1a5bab), [`e1132c3`](https://github.com/gabeklein/expressive/commit/e1132c31e03cd06104aeb9ff50585e5997be5c14), [`837b025`](https://github.com/gabeklein/expressive/commit/837b025ca9ce97867666f9f40ccf87a994a95588), [`a5ece0e`](https://github.com/gabeklein/expressive/commit/a5ece0e1c062fc30384043c2337b301e860e6a1c), [`f443126`](https://github.com/gabeklein/expressive/commit/f443126571924f204fe1d67d8097108ca16317a7), [`865511f`](https://github.com/gabeklein/expressive/commit/865511ff006e7a43523e426d581fa6f3f937ee8b), [`30d548a`](https://github.com/gabeklein/expressive/commit/30d548a7bb8a60d8c2e5829e3245edd64d0051ab), [`58b5eb1`](https://github.com/gabeklein/expressive/commit/58b5eb1ffc1c5e0d87b40d6d57fa0fb332843635), [`8246fc6`](https://github.com/gabeklein/expressive/commit/8246fc676586b8d5a96120f20125135befb3dfb8), [`de5bea3`](https://github.com/gabeklein/expressive/commit/de5bea35e2792011e612afa5741af6c46d8ff83c), [`9eb1a57`](https://github.com/gabeklein/expressive/commit/9eb1a5760c5085d49e08394fd6e8ed167a170e75), [`0539e1f`](https://github.com/gabeklein/expressive/commit/0539e1f68ad9446f2256d020bd5cc42d5247a3b4), [`7013aa5`](https://github.com/gabeklein/expressive/commit/7013aa5186e7f209318550d91b25973e219c4ce4), [`85bd618`](https://github.com/gabeklein/expressive/commit/85bd618dc31b847029b5c6ebaf75f9770b6fd7ce), [`fd5a9aa`](https://github.com/gabeklein/expressive/commit/fd5a9aa9b321821ebb832d3bd9d18a02cd8f87e7), [`b4b5571`](https://github.com/gabeklein/expressive/commit/b4b5571babc77e5d24922b3b7c896cb30ddc715b), [`3eb282b`](https://github.com/gabeklein/expressive/commit/3eb282b0738bced6c582601d59801a54f5c181ae), [`c3503d6`](https://github.com/gabeklein/expressive/commit/c3503d66f1fad89969b49c2daf332bc94e558baa), [`bef6b9b`](https://github.com/gabeklein/expressive/commit/bef6b9b79864ecce9599ca926c51e1ee167c774a), [`755e2cf`](https://github.com/gabeklein/expressive/commit/755e2cf04bee57faa6b2537278b4bf2c603080cf), [`36b08dc`](https://github.com/gabeklein/expressive/commit/36b08dcaf23cc9fbae665474dffcd51056d70d68), [`bef6b9b`](https://github.com/gabeklein/expressive/commit/bef6b9b79864ecce9599ca926c51e1ee167c774a), [`58b5eb1`](https://github.com/gabeklein/expressive/commit/58b5eb1ffc1c5e0d87b40d6d57fa0fb332843635), [`74ee862`](https://github.com/gabeklein/expressive/commit/74ee8625fe2f9bc4fdcdebf0e5c5f95b608ec396), [`1eaf561`](https://github.com/gabeklein/expressive/commit/1eaf56107ecb73dbdece4692e5d318473daf8336), [`9af72c6`](https://github.com/gabeklein/expressive/commit/9af72c695e50c2f619afee7ccc4909031d061c75), [`19ed0c3`](https://github.com/gabeklein/expressive/commit/19ed0c370536dcc21506eb12ffd4c034c5a3e2f4), [`602175b`](https://github.com/gabeklein/expressive/commit/602175b460b4f2b9474cb2134c11e97d08e603a5), [`efb0475`](https://github.com/gabeklein/expressive/commit/efb047574cfdb32d51c37f6ddbd6547937e27f33), [`a74392e`](https://github.com/gabeklein/expressive/commit/a74392e213ac7e3bde184ad5f7d86bc0130b6aed)]:
  - @expressive/mvc@0.102.0
  - @expressive/orm@0.32.0
  - @expressive/sql@0.23.0

## 0.19.0

### Minor Changes

- [#1029](https://github.com/gabeklein/expressive/pull/1029) [`464555c`](https://github.com/gabeklein/expressive/commit/464555c7ccc3d46de6e3006a024c53ef27eac1c7) **Breaking:** `static subset` is removed. A class that has one throws when it is bound or first used, rather than reach the whole table; a page asking for it gets `Request failed.` In its place:

  - `User.where({ role: "admin" })` reads those rows, and its `insert` fills `role`.
  - A `read` and `write` rule returning the same filter holds a page's requests to them. A rule never fills an insert - the page sends the value, or the field has a fallback.
  - `many(Post, "author", { draft: true })` filters a relation's list.

  A `Query`, a `one()` relation and `get(id)` have no filter of the class to apply - give a `Query` its own condition. A hook registered on a subclass sharing its parent's table runs for every row of it - check the row in the handler.

- [#1000](https://github.com/gabeklein/expressive/pull/1000) [`e1a925e`](https://github.com/gabeklein/expressive/commit/e1a925e030297a57ced1ab174786838a7bf640c5) An entity sent as JSON - returned from a server function, or given to `Response.json` or `JSON.stringify` - goes as its new `toJSON()`: its columns, less any marked `internal` or `{ read: false }`, an empty one as `null`, with a relation as its id. Before, it carried every column, every other property, and each related entity already loaded, whole.

  Return a related entity beside it to send both, or override `toJSON()`. A row, as `query` and `insert` give, and a copy, as `{ ...entity }`, still carry every column. A property named `toJSON` or `columns` now throws - rename it; `{ column }` keeps a column's name.

- [#1001](https://github.com/gabeklein/expressive/pull/1001) [`3d51b20`](https://github.com/gabeklein/expressive/commit/3d51b20e15076bb57c36a61e5a4bfec0adb958da) An entity a server function returns arrives on the page as the entity a `load` would give - the same instance if one is loaded, with `set` and `delete` working. It is a plain row where the page never uses the class, or the caller is refused its schema.

- [#973](https://github.com/gabeklein/expressive/pull/973) [`968f8bb`](https://github.com/gabeklein/expressive/commit/968f8bb664cd7290179b4e0de5dbf26e3a2aae6b) An entity class a client module imports from a server module works on the client, under `@expressive/web` or `@expressive/rpc`.

  - Each package gains an `rpc-runtime` entry, imported only by generated code - the stand-in's base class. The class body, fields and methods stay on the server.
  - `Type.server()` returns the function answering a stand-in's requests as `Remote.handle` does - validation, rules, hooks - for a class with a `read` or `write`.
  - The stand-in asks the server for its class's schema once, then runs `load`, `one`, `query`, `insert`, `update` and `delete` by id, and an entity's `set` and `delete`.
  - A `one()` relation of an entity on the page loads on first read, suspending - for every entity that came with it, in one request, by the related class's own rules, whether or not a page imports it. No gate of its folder runs. One with its own `static server` the page must import. `columns` has its id without loading.
  - A column says what clients may do with it, through its stand-in or `Remote.handle`: `{ write: false }` is sent but never taken from a request, `{ read: false }` is taken but never sent or filtered by, and the `internal` modifier - `hash = str(null, internal)` - is both. A row your own server function returns still carries every column.
  - A stand-in's read gets 1000 rows at most, and one matching more is refused as `invalid`.

- [#977](https://github.com/gabeklein/expressive/pull/977) [`4a85fdc`](https://github.com/gabeklein/expressive/commit/4a85fdcd62a85659812b9d49cfe09e118dc5ddcf) A `Query` built on a page with a class from a server module runs on the server, reads only.

  - Selections, counts, relations, joins, groups, order, limit, templates, math and `now` run. Writes, raw SQL and in-memory tables throw on the page.
  - The server checks the query against its own classes and builds its own: each table is scoped by its class's `read` rule, a property its column keeps from clients is refused, every value is bound, and a select sends 1000 rows at most.
  - Limits: 8 tables, each joined by an equality to one named before it; 1000 listed values; no limit or offset on a count.
  - A query is one request, to the first class it names, through that class's gates alone. It reaches any other class of the connection by that class's own `read` rule - a folder's gate does not protect a class's rows, so a `read` of `true` is every row to everyone.
  - A stand-in asks for its schema as its module loads, and the schema now names the class and the classes its relations reach. A page is told at once, by an uncaught error, of a class its server refuses.
  - A property the server doesn't send - `internal`, `{ read: false }`, a getter, a misspelling - throws where a page's `Query` reads it.
  - A page importing from `@expressive/sql` no longer prints Vite warnings about Node modules.

### Patch Changes

- [#1010](https://github.com/gabeklein/expressive/pull/1010) [`048798d`](https://github.com/gabeklein/expressive/commit/048798d7e8ae48ae395ed4231369ca59ad59bb27) Fix `Query` conditions SQLite and Postgres dropped or loosened, matching more rows than asked for - `update` and `delete` included.

  - A condition between two columns of the first table, or of the table written to, now filters: `where(item.a).equal(item.b)`. Before, the statement ran without it.
  - So does one between any two tables, whichever is written or added first.
  - A group of alternatives followed by another condition is parenthesized: `(a OR b) AND c`. Before, it ran as `a OR (b AND c)`.
  - An insert from joined tables keeps its joins.
  - An `update` with both a join and a filter runs. Before, it was a syntax error. One through a left join throws - it ran as an inner join.
  - On `Memory`, a comparison to an empty column, a `null` argument or an empty computed value matches nothing, as in SQL. A literal `null` still matches an empty column.
  - On `Memory`, an `update` or `delete` of a left-joined table writes the rows matched. Before, an unmatched one made it throw.

- [#1016](https://github.com/gabeklein/expressive/pull/1016) [`932895b`](https://github.com/gabeklein/expressive/commit/932895bc42adda3bc462a16bec8cfcb3246abf88) Run `Query` writes and joins on SQLite and Postgres that worked only on `Memory`.

  - A `delete` with a join or a followed relation runs: `where(item.by.name).equal("x"); where(item).delete()`. Before, it was a syntax error.
  - An `update` through a left-joined table runs, writing rows with no match too. Before, it threw.
  - On SQLite, updating the second of two tables of one class runs. Before, it was an error.
  - On Postgres, in-memory rows join wherever they are added. Before, a `select` naming them after an entity table was an error.
  - A table given as a value stands for its key: `where(item).match({ by: user })` joins `user`. Before, it matched nothing on `Memory`, and on SQL a left-joined table was filtered, not joined. A table without a single `id` throws.
  - On SQL, a query writing to two tables throws `A query can write to only one table.` Before, a second write could be dropped or land on the first table.
  - On SQL, an `update` or `delete` with a limit or order throws a clear error rather than a syntax error.

- [#1019](https://github.com/gabeklein/expressive/pull/1019) [`bb85b8f`](https://github.com/gabeklein/expressive/commit/bb85b8fcff3d504f50f02e3a98ab4145e7854bb0) Accept a `Query` template's arguments wherever a single value goes, on every connection.

  - Math takes them: `where(vote).update({ score: add(vote.score, n) })`. Before, `Memory` wrote the argument's source code into the column, and SQL was a syntax error. One that isn't a number throws.
  - `update`, an insert and `in([a, b])` take them, checked and encoded by their column. Before, they threw, or for a relation were a syntax error on SQL. An `undefined` one throws rather than being skipped.
  - An argument given as a limit, an `orEqual` flag, a whole list or row, text, or inside a JSON value or in-memory rows throws a clear error. Before, `match(argument)` matched every row, and a JSON value lost it.
  - In-memory rows, and an insert of several, throw for math, a column or `now` as a value. Before, `Memory` stored the expression itself and SQLite stored `NULL` or an empty value.
  - A page's query on Postgres divides like the other connections: `views / 2` is 2.5 for 5 views. Before, it was 2.

- [#1013](https://github.com/gabeklein/expressive/pull/1013) [`83dd752`](https://github.com/gabeklein/expressive/commit/83dd7524a72e797af75d6bc8d434512b004d030b) Fix `Query` conditions on a relation's columns, and relations read through a left join.

  - A table joined by a nullable relation takes only its row: `where(user.id).equal(post.editor.id)`. Before, `Memory` took every row, `update` and `delete` included, and Postgres threw.
  - Comparing a relation's column to another column filters: `where(post.title).equal(post.editor.name)`. Before, a nullable one matched every row.
  - A required relation read through a left join is left joined: `post.editor.team` is empty where there is no editor. Before, it dropped the row. Its columns are typed as possibly `undefined`.
  - On SQL, a table tied to the others only by a computed value joins: `where(user.rank).equal(add(post.rank, 1))`. One compared only to itself now throws `has no joins`.
  - On SQLite, an `update` joining one class twice runs. Before, it was an error.

- [#1029](https://github.com/gabeklein/expressive/pull/1029) [`464555c`](https://github.com/gabeklein/expressive/commit/464555c7ccc3d46de6e3006a024c53ef27eac1c7) Raw SQL in a `Query` condition stays within it: `where(user.age).equal(where("0 OR 1 = 1"))` renders in parentheses. Before, its `OR` applied to every other condition of the query too.
- Updated dependencies [[`e65dee8`](https://github.com/gabeklein/expressive/commit/e65dee88b09694731d2a90cb3e0944005894b52d), [`048798d`](https://github.com/gabeklein/expressive/commit/048798d7e8ae48ae395ed4231369ca59ad59bb27), [`464555c`](https://github.com/gabeklein/expressive/commit/464555c7ccc3d46de6e3006a024c53ef27eac1c7), [`e1a925e`](https://github.com/gabeklein/expressive/commit/e1a925e030297a57ced1ab174786838a7bf640c5), [`3462642`](https://github.com/gabeklein/expressive/commit/3462642e637a7e8f83d2ab74bd0115078e51a5c8), [`a56303a`](https://github.com/gabeklein/expressive/commit/a56303ac95a1539c245c689978d5305bafbab74f), [`a82d35b`](https://github.com/gabeklein/expressive/commit/a82d35b0afb5c0c54599cb31a0b6bee69d15924a), [`3d51b20`](https://github.com/gabeklein/expressive/commit/3d51b20e15076bb57c36a61e5a4bfec0adb958da), [`932895b`](https://github.com/gabeklein/expressive/commit/932895bc42adda3bc462a16bec8cfcb3246abf88), [`44ed207`](https://github.com/gabeklein/expressive/commit/44ed2073e9fcd9468ada0e3243dde8cfcc52c605), [`bb85b8f`](https://github.com/gabeklein/expressive/commit/bb85b8fcff3d504f50f02e3a98ab4145e7854bb0), [`83dd752`](https://github.com/gabeklein/expressive/commit/83dd7524a72e797af75d6bc8d434512b004d030b), [`968f8bb`](https://github.com/gabeklein/expressive/commit/968f8bb664cd7290179b4e0de5dbf26e3a2aae6b), [`4a85fdc`](https://github.com/gabeklein/expressive/commit/4a85fdcd62a85659812b9d49cfe09e118dc5ddcf), [`1f7477a`](https://github.com/gabeklein/expressive/commit/1f7477a085f2f2db694b7bb7779ca2a9aeacc068), [`77c4814`](https://github.com/gabeklein/expressive/commit/77c481450ac1ee9f7964552b8dea2f61d1eeb7d4), [`464555c`](https://github.com/gabeklein/expressive/commit/464555c7ccc3d46de6e3006a024c53ef27eac1c7), [`ba264ea`](https://github.com/gabeklein/expressive/commit/ba264ea518a118b6ebe71d162f1c80a649fe91fc), [`f08f8d3`](https://github.com/gabeklein/expressive/commit/f08f8d326fd85408109c9357a2d94e9f87e6065f)]:
  - @expressive/mvc@0.101.0
  - @expressive/orm@0.31.0
  - @expressive/sql@0.22.0

## 0.18.1

### Patch Changes

- Updated dependencies [[`0a8c3c9`](https://github.com/gabeklein/expressive/commit/0a8c3c9e7bef00c59a05ab9cd58491c85b81a551)]:
  - @expressive/orm@0.30.0
  - @expressive/sql@0.21.1

## 0.18.0

### Minor Changes

- [#141](https://github.com/gabeklein/expressive-orm/pull/141) [`0969fed`](https://github.com/gabeklein/expressive-orm/commit/0969fed99858f39e489a865ef1e455b6a0e89b17) `one(false)` resolves the first entity or `undefined`, without a filter - on a class, a `where` list and a `many()` relation. It is `one(undefined, false)`: `await claim.claimants.one(false)`.

- [#143](https://github.com/gabeklein/expressive-orm/pull/143) [`056d052`](https://github.com/gabeklein/expressive-orm/commit/056d05264e136726be313877a798045e83280640) A loaded `many()` relation selects again when an effect or component starts reading it and nothing else is. It shows the members it has, then updates in place - rows written elsewhere join and rows no longer matching leave. Re-renders, further readers, reads outside an effect and a reader within a second of the load select nothing.

### Patch Changes

- Updated dependencies [[`0969fed`](https://github.com/gabeklein/expressive-orm/commit/0969fed99858f39e489a865ef1e455b6a0e89b17), [`056d052`](https://github.com/gabeklein/expressive-orm/commit/056d05264e136726be313877a798045e83280640)]:
  - @expressive/orm@0.29.0
  - @expressive/sql@0.21.0

## 0.17.0

### Minor Changes

- [#114](https://github.com/gabeklein/expressive-orm/pull/114) [`36991fd`](https://github.com/gabeklein/expressive-orm/commit/36991fdf9d6e48bc33fa8dfde04c86a14df4c12b) `query(where?, limit?, from?)` pages by keyset: each batch continues after the last row's order values, so rows inserted or deleted ahead of the reader no longer shift the batches. `from` as a row this read returned resumes after it - one sent through JSON works. Numeric offset is gone. A `null` in an order column, or a composite key as order, throws rather than fall back to offset. A limit of `0` is an empty read; `Infinity` is every match in one batch.

- [#131](https://github.com/gabeklein/expressive-orm/pull/131) [`abb6199`](https://github.com/gabeklein/expressive-orm/commit/abb6199d845cec5914288ce6fd2896161365a1fb) `Class.query(where?, limit?, offset?)` returns a lazy `Type.Query` in place of a promise or `Type.Results`. Nothing is selected until it is awaited or iterated, and each await selects again, as a builder `Query` does.

  Breaking: the value is a thenable, not a `Promise` - `instanceof Promise` no longer holds, and a call that is never awaited no longer runs. `Type.Results` is now `Type.Query<T>`, and the filter object's type, `Type.Query<T>` before, is `Type.Filter<T>`. Iterating a query without a `limit` yields its rows as one batch.

- [#138](https://github.com/gabeklein/expressive-orm/pull/138) [`2653796`](https://github.com/gabeklein/expressive-orm/commit/2653796fd10c7819c0aa62829d44abeb3ddc92c4) `Class.load` is deprecated - `await Class.where(filter, limit)` resolves the same entities, as a list. It still works and resolves a plain array.

- [#139](https://github.com/gabeklein/expressive-orm/pull/139) [`710cbee`](https://github.com/gabeklein/expressive-orm/commit/710cbee9e617918a68783b4671c191ae980ad7ab) `many(Other, filter)` and `many(Other, key, filter)` - a filter that narrows and orders a relation. It applies to the list and to every read through it, and `insert` fills its plain values beside the foreign key.

- [#137](https://github.com/gabeklein/expressive-orm/pull/137) [`820accf`](https://github.com/gabeklein/expressive-orm/commit/820accfa908f69e44cc08641a6a76e7d5e36392d) `many()` is now a `Type.List` - `author.posts` is `Post.where({ author })`, kept for the entity's life. It is an array of the related entities that loads on first use: await it, or read it in an effect or component, where it suspends. It follows its own inserts, its members' changes and their deletes, so a view renders a relation straight from its entity. It keeps `query`, `one` and `insert`, and gains `where` and `count`.

  Breaking: a `many()` field is an array, not a plain object of methods, and awaiting it loads and resolves the list. `load()` on a relation is deprecated - await the relation, or a `where` on it.

- [#132](https://github.com/gabeklein/expressive-orm/pull/132) [`4187922`](https://github.com/gabeklein/expressive-orm/commit/4187922ab3a8423b1db8551f32689ac85b79eb00) A `Type.Query` can be narrowed: `query(more, limit?, from?)` returns a narrower query without selecting. It never reads outside the one it came from - a plain value in the outer query wins over a new one, and its other conditions apply beside it.

  Breaking: a read without `asc()` / `desc()` is newest first even when it filters - before, an unlimited read with a condition came back in storage order. `Class.load(where, 0)` loads nothing, as `query` with a limit of `0` reads nothing - before, `0` meant every match; pass `Infinity` or omit the limit for that.

- [#136](https://github.com/gabeklein/expressive-orm/pull/136) [`831fb18`](https://github.com/gabeklein/expressive-orm/commit/831fb18ad0c4beb8c5d43cfbdd7b0017bb7e0b8a) `Class.where(filter, limit?)` - the live entities matching a filter, as a `Type.List`: a real array that loads on first use and follows its members. Nothing is selected until it is awaited or read; awaited, it loads once and resolves the same list. The filter is required - `true` matches every row. `one`, `count` and `query` read without loading it, `where(more)` narrows, and `insert` creates through the filter - filling each property it sets to a plain value, rejecting a different one - and adds the entity. Held in a Model with `set(() => Class.where(...))`, a change to a member updates readers of its slot and a deleted member leaves.

  Requires `WeakRef` and `FinalizationRegistry` in the runtime.

### Patch Changes

- Updated dependencies [[`36991fd`](https://github.com/gabeklein/expressive-orm/commit/36991fdf9d6e48bc33fa8dfde04c86a14df4c12b), [`abb6199`](https://github.com/gabeklein/expressive-orm/commit/abb6199d845cec5914288ce6fd2896161365a1fb), [`2653796`](https://github.com/gabeklein/expressive-orm/commit/2653796fd10c7819c0aa62829d44abeb3ddc92c4), [`710cbee`](https://github.com/gabeklein/expressive-orm/commit/710cbee9e617918a68783b4671c191ae980ad7ab), [`820accf`](https://github.com/gabeklein/expressive-orm/commit/820accfa908f69e44cc08641a6a76e7d5e36392d), [`4187922`](https://github.com/gabeklein/expressive-orm/commit/4187922ab3a8423b1db8551f32689ac85b79eb00), [`831fb18`](https://github.com/gabeklein/expressive-orm/commit/831fb18ad0c4beb8c5d43cfbdd7b0017bb7e0b8a)]:
  - @expressive/orm@0.28.0
  - @expressive/sql@0.20.0

## 0.16.1

### Patch Changes

- Updated dependencies [[`d332938`](https://github.com/gabeklein/expressive-orm/commit/d33293898de6c6e6ede7b52b348a7c761188ed8d), [`6a085e5`](https://github.com/gabeklein/expressive-orm/commit/6a085e540c20d656605b1701e89364932f1db592)]:
  - @expressive/sql@0.19.0

## 0.16.0

### Minor Changes

- [#122](https://github.com/gabeklein/expressive-orm/pull/122) [`839ec6f`](https://github.com/gabeklein/expressive-orm/commit/839ec6f5ad4ac3ed0d28cf3ba9a189768feb088c) Connections take raw SQL as a template: `` db.sql`SELECT ... WHERE id = ${id}` `` binds each value in the dialect's placeholders, nests fragments, and runs in the current session and transaction - awaited for rows, `.run()` for the rows changed. `SQLiteConnection.prepare` also takes raw SQL text, as Postgres already does, binding a Date in the connection's `timestamps` storage.

### Patch Changes

- Updated dependencies [[`839ec6f`](https://github.com/gabeklein/expressive-orm/commit/839ec6f5ad4ac3ed0d28cf3ba9a189768feb088c)]:
  - @expressive/sql@0.18.0

## 0.15.0

### Minor Changes

- [#115](https://github.com/gabeklein/expressive-orm/pull/115) [`78bcdba`](https://github.com/gabeklein/expressive-orm/commit/78bcdba0672126ccddada3807d9a7b06a0aae3e1) Breaking: a field's datatype is `datatype`, not `type`, so "type" names only an entity class. Declare it as `str({ datatype: "varchar", length: 255 })` and read it as `field.datatype`; `sql.*` shorthand is unchanged. Each helper's `Types` interface is `Datatypes` and `DataType` is `Datatype` - `str.Datatypes`, `num.Datatype`. A `Connection.Codec` lists `datatypes` and renders its schema type with `storage(field)`, applied by `_storage`.

- [#119](https://github.com/gabeklein/expressive-orm/pull/119) [`53bfb7e`](https://github.com/gabeklein/expressive-orm/commit/53bfb7eb87a372e086793fde9376fa43d71c2a07) Peer `@expressive/mvc` `^0.100.0`, the current line. Upgrade mvc alongside.

### Patch Changes

- Updated dependencies [[`78bcdba`](https://github.com/gabeklein/expressive-orm/commit/78bcdba0672126ccddada3807d9a7b06a0aae3e1), [`53bfb7e`](https://github.com/gabeklein/expressive-orm/commit/53bfb7eb87a372e086793fde9376fa43d71c2a07)]:
  - @expressive/orm@0.27.0
  - @expressive/sql@0.17.0

## 0.14.0

### Minor Changes

- [#116](https://github.com/gabeklein/expressive-orm/pull/116) [`85cb55e`](https://github.com/gabeklein/expressive-orm/commit/85cb55ec8fb23a1e294db32a2d2f61565c12c4c8) Peer `@expressive/mvc` `^0.99.0`, the current line. Upgrade mvc alongside. Entity `set()` drops the `set(key, config)` overload, as mvc 0.99 does - listen for an entity's destroy with `set(null, callback)`.

### Patch Changes

- Updated dependencies [[`85cb55e`](https://github.com/gabeklein/expressive-orm/commit/85cb55ec8fb23a1e294db32a2d2f61565c12c4c8)]:
  - @expressive/orm@0.26.0
  - @expressive/sql@0.16.0

## 0.13.0

### Minor Changes

- [#110](https://github.com/gabeklein/expressive-orm/pull/110) [`6ee5eec`](https://github.com/gabeklein/expressive-orm/commit/6ee5eec11c0d390e10b5ff3138ee909de9cb14cd) Peer `@expressive/mvc` `^0.97.1`, the current line. Upgrade mvc alongside.

### Patch Changes

- Updated dependencies [[`0e12269`](https://github.com/gabeklein/expressive-orm/commit/0e1226976e7c0f5aba77d04b463c78b376a88cb2), [`6ee5eec`](https://github.com/gabeklein/expressive-orm/commit/6ee5eec11c0d390e10b5ff3138ee909de9cb14cd), [`f05f263`](https://github.com/gabeklein/expressive-orm/commit/f05f263ba7a3c4b507cf48875275873df63036b6), [`6671d06`](https://github.com/gabeklein/expressive-orm/commit/6671d06759335db61c6ad1af1074a57a299f1118)]:
  - @expressive/orm@0.25.0
  - @expressive/sql@0.15.0

## 0.12.0

### Minor Changes

- [#104](https://github.com/gabeklein/expressive-orm/pull/104) [`6ab19e0`](https://github.com/gabeklein/expressive-orm/commit/6ab19e07b62924febeeddbb0a6c06218bab40e14) Peer `@expressive/mvc` `^0.96.0`, the release `@expressive/ui`'s `form` builds on. Upgrade mvc alongside.

### Patch Changes

- Updated dependencies [[`6ab19e0`](https://github.com/gabeklein/expressive-orm/commit/6ab19e07b62924febeeddbb0a6c06218bab40e14), [`37153ce`](https://github.com/gabeklein/expressive-orm/commit/37153ce6646b28f8b790fb62a0a675ccfd170b7b), [`ef6d021`](https://github.com/gabeklein/expressive-orm/commit/ef6d021a19f49cd45b72684ad92ed5d840ccb5d4)]:
  - @expressive/orm@0.24.0
  - @expressive/sql@0.14.0

## 0.11.1

### Patch Changes

- Updated dependencies [[`7af88eb`](https://github.com/gabeklein/expressive-orm/commit/7af88ebb7c54500cf050327d81d07c7d2fa43b5a)]:
  - @expressive/orm@0.23.0
  - @expressive/sql@0.13.1

## 0.11.0

### Minor Changes

- [#84](https://github.com/gabeklein/expressive-orm/pull/84) [`ffe020c`](https://github.com/gabeklein/expressive-orm/commit/ffe020ccb92b4beb80447a3002f3687b0cb7605f) `PGConnection` and `PGLiteConnection` take `{ live: false }` to turn off live rows - no LISTEN, so no client is held between requests, as Cloudflare Workers and Hyperdrive need.

- [#91](https://github.com/gabeklein/expressive-orm/pull/91) [`8774661`](https://github.com/gabeklein/expressive-orm/commit/8774661aef7f1406ff9013c335413c0fcf298ae6) `db.session(fn, client)` runs every statement inside on `client` - a `pg` `Client` or `Pool` for `PGConnection`, a `PGlite` for `PGLiteConnection` - transactions included, so a Worker can open a client per request from Hyperdrive and close it after.

  `sync`, or awaiting the connection, inside a session on a client other than the connection's own rejects - sync from a deploy step.

### Patch Changes

- [#89](https://github.com/gabeklein/expressive-orm/pull/89) [`7f58539`](https://github.com/gabeklein/expressive-orm/commit/7f58539bc120268aa6b8f0953232c9f4c17904fd) A nullability mismatch names both sides - `Column title in table post allows NULL, but Post.title is required` - in place of `has incorrect nullable value`.

- [#81](https://github.com/gabeklein/expressive-orm/pull/81) [`dd1d90c`](https://github.com/gabeklein/expressive-orm/commit/dd1d90c006305e824e1b48f75585856460b16561) Declare the packages free of side effects, so a bundle importing only entities from `@expressive/sql` or `@expressive/postgres` drops SQLite, Postgres and `sql-formatter` - it matches importing the same names from `@expressive/orm`.
- Updated dependencies [[`7c69ac6`](https://github.com/gabeklein/expressive-orm/commit/7c69ac699a94f3586b20db5cff161f1298640692), [`7f58539`](https://github.com/gabeklein/expressive-orm/commit/7f58539bc120268aa6b8f0953232c9f4c17904fd), [`dd1d90c`](https://github.com/gabeklein/expressive-orm/commit/dd1d90c006305e824e1b48f75585856460b16561), [`0c262b3`](https://github.com/gabeklein/expressive-orm/commit/0c262b3bed35a4f70d469d8b568bcef01a642355), [`cc010a9`](https://github.com/gabeklein/expressive-orm/commit/cc010a9c6d05aeb9887fcff8e765c898eb9c82d7), [`95fbe6b`](https://github.com/gabeklein/expressive-orm/commit/95fbe6bb05b9b03d7fab5b66359881c5010a2d28), [`1ee58d4`](https://github.com/gabeklein/expressive-orm/commit/1ee58d4b607af3edcf3f8fdabf8c8c58fabefd35)]:
  - @expressive/orm@0.22.0
  - @expressive/sql@0.13.0

## 0.10.1

### Patch Changes

- [#78](https://github.com/gabeklein/expressive-orm/pull/78) [`3a60a89`](https://github.com/gabeklein/expressive-orm/commit/3a60a895b1e2418fec9d4b41dfbd18b74a9dfb7b) SQLite stores a `timestamp` as INTEGER epoch milliseconds again, and the connection chooses: `SQLiteConnection.new(types, source, { timestamps })` takes `"ms"` (default), `"seconds"` or `"iso"` (ISO 8601 UTC text). `sql.now` in a `Query` or comparison, and a `fallback: sql.now` column default, render in the connection's storage, so `lessThan(sql.now)` and `date.created()` are right on an integer column. `sync`, `plan` and `expressive sql check` refuse a timestamp column declared the other way - INTEGER under `"iso"`, TEXT under `"ms"` - naming the option that keeps it, where before they reported plain type drift and `sync --force` would cast epoch numbers to unreadable text. `date` and `time` types stay text. Published packages now include `CHANGELOG.md`.

  **Breaking:** a SQLite or D1 database created by 0.6 through 0.11 keeps timestamps as ISO text; `sync` now refuses it until you pass `{ timestamps: "iso" }` or migrate the columns.

- Updated dependencies [[`3a60a89`](https://github.com/gabeklein/expressive-orm/commit/3a60a895b1e2418fec9d4b41dfbd18b74a9dfb7b)]:
  - @expressive/sql@0.12.0
  - @expressive/orm@0.21.1

## 0.10.0

### Minor Changes

- [#73](https://github.com/gabeklein/expressive-orm/pull/73) [`4c19f4b`](https://github.com/gabeklein/expressive-orm/commit/4c19f4b25a643b3e5526bd7552ffcd3545ff0809) `Remote` requests carry a format version, `v: 1`, and `Remote.handle` refuses with a `Remote.Error` whose `code` says why: `version`, `malformed`, `unknown`, `invalid` or `failed`. Failures past validation still read `Request failed.`, with the original as `cause`; errors thrown by `check` pass through.

  **Breaking:** a server on this version refuses requests without `v` - those from a 0.20 `Remote` client - with code `version`. Update client and server together.

### Patch Changes

- Updated dependencies [[`4c19f4b`](https://github.com/gabeklein/expressive-orm/commit/4c19f4b25a643b3e5526bd7552ffcd3545ff0809)]:
  - @expressive/orm@0.21.0
  - @expressive/sql@0.11.0

## 0.9.0

### Minor Changes

- [#69](https://github.com/gabeklein/expressive-orm/pull/69) [`b9a1b16`](https://github.com/gabeklein/expressive-orm/commit/b9a1b164559577122bb9f1b134f9b4792dcecadd) A class bound as an object - `Connection.new({ User, Post })` - takes its default table name from its key, in snake case. Keys survive minification where class names don't, so a bundled app keeps its tables without `static table`. An explicit `static table` still wins, and an array binds as before. A class listed twice now throws.

  **Breaking:** an object whose key differs from the class name - `{ users: User }` - now reads and writes table `users` where it used `user`. `sync` would create the new table empty. Set `static table = "user"` to keep the old one.

- [#70](https://github.com/gabeklein/expressive-orm/pull/70) [`7adc7a0`](https://github.com/gabeklein/expressive-orm/commit/7adc7a034d0fc4d6e5d7a9eee8f54ff63df69495) `Remote` - a connection forwarding every read and write through a function you give it, to `Remote.handle(connection, options)` on a server. Requests name classes by the key they are bound under and fields by property, never table or column, so the server alone decides storage. The server validates each request and runs it as the class's own statics would, and masks failures past validation as `Request failed.`; `expose` names the classes and properties served and `check` authorizes each request with a context you pass. Reads, inserts, writes by id, relations and instance writes travel; `count`, writes by filter, `Query`, transactions and live rows don't.

  SQL generation now refuses an unknown operator, sort order, or a limit or offset that isn't a whole number. A failed SQLite statement over 4KB is reported unformatted. Ordering by, or matching null on, a required relation no longer throws.

### Patch Changes

- Updated dependencies [[`b9a1b16`](https://github.com/gabeklein/expressive-orm/commit/b9a1b164559577122bb9f1b134f9b4792dcecadd), [`7adc7a0`](https://github.com/gabeklein/expressive-orm/commit/7adc7a034d0fc4d6e5d7a9eee8f54ff63df69495)]:
  - @expressive/orm@0.20.0
  - @expressive/sql@0.10.0

## 0.8.1

### Patch Changes

- [#64](https://github.com/gabeklein/expressive-orm/pull/64) [`e38054e`](https://github.com/gabeklein/expressive-orm/commit/e38054e27400a618b31b5f0f7845f2be3cc54cac) Agent skills checked against the source: test setup on `Memory` and how classes join the last connection, persisted `Memory`, React Native, forcing a sync, the CLI entry, Postgres `sync(false)` and `static schema`, and corrections to `timezone`, `one(id)` and `static schema`. `Connection`'s JSDoc is attached to the class again.
- Updated dependencies [[`2ddee0c`](https://github.com/gabeklein/expressive-orm/commit/2ddee0c5d766eb48e4d992cfdfc22fc34f3ec550), [`d8a845d`](https://github.com/gabeklein/expressive-orm/commit/d8a845d97914029de95998b4731d34c57720b440), [`e38054e`](https://github.com/gabeklein/expressive-orm/commit/e38054e27400a618b31b5f0f7845f2be3cc54cac)]:
  - @expressive/orm@0.19.0
  - @expressive/sql@0.9.1

## 0.8.0

### Minor Changes

- [#54](https://github.com/gabeklein/expressive-orm/pull/54) [`3ff4f2b`](https://github.com/gabeklein/expressive-orm/commit/3ff4f2b7cc5086e0740780398db410e88a8dcad0) Breaking: `Type.one(where?, expect?)` resolves the live entity, loaded as `load(where, 1)` - a loaded entity settles the fetched row and is returned as is. It takes a filter only; `get(id)` covers ids, and an id throws. `Type.find` is now `Type.query(where?, limit?, offset?)`, still resolving frozen rows through the driver's `select` alone; `query(callback)` stays the `Query` builder, and `query()` without arguments now reads rows rather than building a `Query`. `rows()` handles follow: `find` is `query`, and `one` resolves an entity.

  `date.created()` marks the class's recency. Without a filter - `{}` and all-`undefined` filters included - `query`, `load` and `one` take the newest first by it then by `id`, else by an incrementing `id`, else unordered - and `one()` without a filter then throws asking for one. A second `created()` on one class throws.

- [#56](https://github.com/gabeklein/expressive-orm/pull/56) [`d946b59`](https://github.com/gabeklein/expressive-orm/commit/d946b597a91d1f4219aee47301d6b9adea29c563) Breaking: `Type.all(pageSize, where?)` is gone - use `query(where, pageSize)`, arguments swapped. `query(where, limit, offset?)` with a numeric `limit` now returns `Type.Results` rather than a plain `Promise<Columns[]>`: it resolves its first `limit` rows when awaited and, iterated with `for await`, yields every match `limit` rows per select. A `limit` typed `number | undefined` resolves rows. A limit of `0` reads every match in one batch. `rows()` handles follow.

  A read with a limit is always totally ordered: the filter's `asc()` / `desc()`, else the class's newest first, then by id. Every limited select now carries an `ORDER BY` - `one`, `load(where, limit)` and the by-id load behind `get` included. `one({ ... })` now resolves the newest match rather than any.

### Patch Changes

- Updated dependencies [[`3ff4f2b`](https://github.com/gabeklein/expressive-orm/commit/3ff4f2b7cc5086e0740780398db410e88a8dcad0), [`d946b59`](https://github.com/gabeklein/expressive-orm/commit/d946b597a91d1f4219aee47301d6b9adea29c563)]:
  - @expressive/orm@0.18.0
  - @expressive/sql@0.9.0

## 0.7.2

### Patch Changes

- Updated dependencies [[`5e6ac69`](https://github.com/gabeklein/expressive-orm/commit/5e6ac69fd0980879590d6d0bf7dddd00fed76615), [`9f0596d`](https://github.com/gabeklein/expressive-orm/commit/9f0596dfa3f9c3921f1f440aa49e88ffa37d48ec)]:
  - @expressive/orm@0.17.0
  - @expressive/sql@0.8.3

## 0.7.1

### Patch Changes

- Updated dependencies [[`da081bd`](https://github.com/gabeklein/expressive-orm/commit/da081bd0ed401965f6ec097099034022adb6e215)]:
  - @expressive/orm@0.16.0
  - @expressive/sql@0.8.2

## 0.7.0

### Minor Changes

- [#51](https://github.com/gabeklein/expressive-orm/pull/51) [`8905fb4`](https://github.com/gabeklein/expressive-orm/commit/8905fb4a3553437e2ac3d7c3e33e564c7a46cd55) Fields declare portable datatypes and connections own storage. A field checks plain values the same on every side - integer ranges, decimal precision and scale, string length - and a connection takes and returns them, Dates and JSON values included, storing them through codecs chosen by the field's base helper (`Connection.Codec`, a protected `codecs` getter). One schema module importing only `@expressive/orm` binds to SQLite, D1, Postgres, `memory()` or a connection forwarding to a server, and the SQL floor checks forwarded values again before storing them. `Connection.new` throws for a field the connection can't store.

  Breaking: orm declares the portable types - `str` text, varchar, char, uuid; `num` integer (now the default everywhere), smallint, bigint, real, double, decimal, numeric; `date` timestamp, date, time, with `timezone`; `bool` boolean. Storage-only types are dropped - `date` ms, seconds, integer and text, `num` float, `bool` with `either`, `one` integer and bigint (a relation takes its key's type), Postgres `serial` and `interval` - with their `sql.*` tokens. The column classes and `X.Type` hooks are gone (`StringColumn`, `NumericColumn`, `BooleanColumn`, `TimeColumn`, `ForeignColumn`); `@expressive/sql` exports `codecs` instead. `Field.datatype` is gone. `memory()` stores values as given.

  Every helper gains `.and(...presets)`, returning the same helper with those options first; `date.created` and `date.updated` are presets of `date`.

  A `date({ type: "date" })` column is a calendar day, not an instant: a Date gives its local day, a `"YYYY-MM-DD"` string is that day, and it reads as local midnight. It crosses every connection and is stored as `YYYY-MM-DD`, so a client and server in different time zones agree.

- [#50](https://github.com/gabeklein/expressive-orm/pull/50) [`f5cafff`](https://github.com/gabeklein/expressive-orm/commit/f5cafff8d048e390a48dd6c67315ccdc2496e464) `Type.load(where?, limit?, offset?)` resolves live entities for a filter in one select, reusing and settling loaded ones; `rows()` handles gain `load`. `connection.before(Type, { delete(row) })` gates a delete by id - a throw cancels it - and `connection.after(Type, { delete(row) })` runs best-effort effects once it is done: awaited, errors logged rather than thrown, after commit inside a transaction. Each returns a remover.

### Patch Changes

- Updated dependencies [[`8905fb4`](https://github.com/gabeklein/expressive-orm/commit/8905fb4a3553437e2ac3d7c3e33e564c7a46cd55), [`f5cafff`](https://github.com/gabeklein/expressive-orm/commit/f5cafff8d048e390a48dd6c67315ccdc2496e464)]:
  - @expressive/orm@0.15.0
  - @expressive/sql@0.8.0

## 0.6.1

### Patch Changes

- Updated dependencies [[`7024b85`](https://github.com/gabeklein/expressive-orm/commit/7024b85d4386b1aad9f238543926d1b1dd5980d9)]:
  - @expressive/sql@0.7.0

## 0.6.0

### Minor Changes

- [#47](https://github.com/gabeklein/expressive-orm/pull/47) [`9cf9cde`](https://github.com/gabeklein/expressive-orm/commit/9cf9cde5a0b5e74c8f514e44ee68a88d7cb63f03) Driver seams move to `@expressive/orm/driver`: `Builder`, `Where`, `Computed`, `DataField`, `DataTable`, `Parameter` and `QueryTemplate`. The root entry - and `@expressive/sql`'s, which re-exports it - keeps the app API. `Where` stays on the root as a type. A driver imports these, and `evaluate`, from `@expressive/orm/driver`.

### Patch Changes

- [#40](https://github.com/gabeklein/expressive-orm/pull/40) [`1d1dbb5`](https://github.com/gabeklein/expressive-orm/commit/1d1dbb55f3b0cccb2049d41035aa31f7772ed65e) **`Generator` exposes protected hooks for dialects.** `literal(value)` renders every literal in values, `SET` and `WHERE`; `insertWith(cte, into, select)` places a data CTE in an insert; `table(table)` renders a table with its alias for `FROM`, joins, `UPDATE` and `DELETE`. A schema-qualified table's alias is now quoted everywhere, fixing Postgres queries and updates that aliased one.

- [#44](https://github.com/gabeklein/expressive-orm/pull/44) [`567a398`](https://github.com/gabeklein/expressive-orm/commit/567a3982aeea543aeadec8d9529b836187671330) Ship each package's agent skill in the package, at `skills/expressive-<pkg>/SKILL.md`, so the docs an agent reads match the installed version. Agents read them from `node_modules/@expressive/<pkg>/skills/` - point one there with a line in `AGENTS.md`, or `npx skills add gabeklein/expressive`.
- Updated dependencies [[`7603ed0`](https://github.com/gabeklein/expressive-orm/commit/7603ed0b12d4305c34adc1cca5b0126dcdde01ee), [`1d1dbb5`](https://github.com/gabeklein/expressive-orm/commit/1d1dbb55f3b0cccb2049d41035aa31f7772ed65e), [`acd61f1`](https://github.com/gabeklein/expressive-orm/commit/acd61f112e38d330fe7c990e974bf6595a59699a), [`9cf9cde`](https://github.com/gabeklein/expressive-orm/commit/9cf9cde5a0b5e74c8f514e44ee68a88d7cb63f03), [`4f3e23c`](https://github.com/gabeklein/expressive-orm/commit/4f3e23c9e75cd4f9dc65e7ebda02577829e4d0d1), [`567a398`](https://github.com/gabeklein/expressive-orm/commit/567a3982aeea543aeadec8d9529b836187671330), [`acd61f1`](https://github.com/gabeklein/expressive-orm/commit/acd61f112e38d330fe7c990e974bf6595a59699a), [`0c5d036`](https://github.com/gabeklein/expressive-orm/commit/0c5d03630311ccbcbfa29515537577ad509ecaac), [`7603ed0`](https://github.com/gabeklein/expressive-orm/commit/7603ed0b12d4305c34adc1cca5b0126dcdde01ee)]:
  - @expressive/orm@0.14.0
  - @expressive/sql@0.6.0

## 0.5.0

### Minor Changes

- [#22](https://github.com/gabeklein/expressive-orm/pull/22) [`23f442c`](https://github.com/gabeklein/expressive-orm/commit/23f442c449927b10c9fb9b240eaa5161e6a01672) **Datatypes as modifiers.** `sql.*` names a column's datatype, with factories for sized ones: `num(sql.bigint, null)`, `str(sql.varchar(120), unique)`, `num(sql.decimal(10, 2))`. A datatype of another helper, like `num(sql.text)`, is a type error. `@expressive/postgres` adds `sql.serial`, `sql.timestamptz`, `sql.timetz` and `sql.interval`. `unique` and `index` join `optional` as modifiers; `null` replaces `orNull`, which is deprecated.

  **Indexes.** `index`, or `{ index: "name" }`, makes `sync` create a missing index, named `<table>_<column>` by default. On SQLite an existing single-column index on the column counts.

  **`key()` declares any id.** `key()` is an incrementing integer, typed `number`; `key(sql.text, { column: "name" })` a string required on insert; `key(sql.uuid)` a string generated on insert as a UUIDv7 when absent. A non-integer numeric key does not increment. `uuid()` is deprecated for `key(sql.uuid)` or `str(sql.uuid)`.

  **Epoch dates.** `date(sql.ms)` stores a `Date` as epoch milliseconds - INTEGER on SQLite, BIGINT on Postgres; `date(sql.seconds)` names the existing epoch-seconds `integer` storage.

  **`Query` is a `Promise`.** It has `catch` and `finally`, so returning one from an async function typechecks.

- [#16](https://github.com/gabeklein/expressive-orm/pull/16) [`d4ee4e4`](https://github.com/gabeklein/expressive-orm/commit/d4ee4e443867520f8422b4c9b5bb240157ae3449) `@expressive/postgres` runs Expressive ORM entities on Postgres and PGLite, and keeps loaded entities live as rows change. It depends on and re-exports `@expressive/sql`: import `Type`, `Query`, the field helpers and `PGConnection` or `PGLiteConnection` from here.

  **Connections**

  - `PGConnection.new(types, config)` - a connection string, `pg` `PoolConfig` or `Pool`. `PGLiteConnection.new(types, dataDir | pglite, options)`.
  - Awaiting a connection runs `sync`: verify existing tables, create missing ones, add missing columns with their foreign keys, install triggers. `PGConnection` creates them too. A column it cannot add - primary, `NOT NULL` without a `fallback`, `unique` with a `fallback` - is reported with the reason and nothing changes; a missing `optional` one is left absent. Type drift is reported, never altered; columns not on the class are ignored. `sync(false)` throws for a missing column too.
  - Reopening verifies parameterized and aliased types - `varchar(n)`, `char(n)`, `numeric(p,s)`, `timestamp (p)`, `serial`, `float`, `double` - ignoring length and precision.
  - `close()` ends a `Pool` or `PGlite` only when the connection created it.
  - `Type.find`, `one`, `insert`, `new`, `update`, `delete`, an entity's `set` and `Type.query` execute against the database; `insert` reads the stored row back through `RETURNING`, generated `id` and defaults included.
  - `@expressive/orm` and `@expressive/sql` are dependencies; `@expressive/mvc` is a peer; `pg` and `@electric-sql/pglite` (`>=0.2.16`) are optional peers.

  **Live rows** over LISTEN/NOTIFY. `sync` installs an `expressive_notify()` trigger function and a trigger per table, which `pg_notify` the `expressive_orm` channel with `{ table, op, id, row }` - `row` omitted past 8000 bytes, and reloaded. Other payloads on the channel are ignored. `PGConnection` listens on a client of its pool, `PGLiteConnection` through PGLite's `listen`, from the first entity loaded until the connection is closed. Entities loaded through either follow changes made by any client. Requires Postgres 14+ (`CREATE OR REPLACE TRIGGER`); a pooler in transaction mode drops notifications.

  **Datatypes** come from sql's shared vocabulary, so a column config moves between SQLite and Postgres unchanged. Postgres adds `num` `serial`, `date` `interval` with `fields` (schema only for now), and `timezone` on `timestamp` and `time`. `TimeColumn` exports postgres's subclass.

  **Behaviour**

  - An incrementing `id` renders `GENERATED BY DEFAULT AS IDENTITY`, so an explicit id inserts; the sequence does not advance past it.
  - Schema renders `PRIMARY KEY` for any primary column (the default `id` no longer adds `UNIQUE`), `DEFAULT` for every `fallback` with `"NOW"` as `CURRENT_TIMESTAMP`, and `one()`'s `onDelete` / `onUpdate` on the foreign key. `json` is `TEXT`.
  - `bool` binds JS booleans to `boolean` columns. A `timestamp` without `timezone` stores and reads UTC with milliseconds, as a `Date` or a string. A `time` with `timezone` reads as a `Date`.
  - `RETURNING` renders through sql's generator; a query without a connection prints orm's intent dump.

  **Packaging.** ESM only, built with tsdown.

  Requires `@expressive/mvc` `^0.94.0`.

- [#22](https://github.com/gabeklein/expressive-orm/pull/22) [`0149fbe`](https://github.com/gabeklein/expressive-orm/commit/0149fbefd67b74f87ac9599b6f9b9bde4935e434) **A relation's column is named after its property.** `author = one(User)` stores `author_id`, not `user_id`; relations named after their class keep their column. Two fields on one column throw when the class is first used. On a table still holding the old column, sync reports the relation instead of adding an empty one: add `{ column: "user_id" }` to keep it.

- [#22](https://github.com/gabeklein/expressive-orm/pull/22) [`b9d339f`](https://github.com/gabeklein/expressive-orm/commit/b9d339f65bfdaf9fc68d06e2d4d9b509c86600b8) **`expressive sql check | sync [--force] <entry>`.** A bin, shared by `@expressive/*` packages, that imports the module creating your connections with `sync` held back, then reports or applies what each connection's schema needs. `check` exits 1 when anything would change and marks drift `--force` can rebuild.

  **`plan(force?)`.** SQL connections return what `sync` would do - `{ steps, problems }`, each step with `action`, `reason` and `sql` - without doing it. `sync` applies the plan in one transaction, and verify-only `sync(false)` now also reports missing indexes. A table referencing one the same sync creates no longer fails as a missing referenced table.

  **`sync(true, true)` rebuilds drift.** A column whose type or nullability differs from its class is altered on Postgres and rebuilt with its table on SQLite, keeping columns the class doesn't declare, indexes and triggers, and casting values. It refuses while a row would not fit - a NULL under `NOT NULL`, or text that is not a number for a numeric column - or while any row references a missing one. `plan()` is abstract on `Connection`; a custom subclass implements it.

- [#22](https://github.com/gabeklein/expressive-orm/pull/22) [`3c9c7a2`](https://github.com/gabeklein/expressive-orm/commit/3c9c7a2737be328077bf4c8c34060b60fbf338ef) **Transactions.** `connection.transaction(fn)` runs `fn` in one database transaction, committing when it resolves and rolling back when it throws. Statements inside join it without a handle, through `AsyncLocalStorage` loaded on first use; a nested call joins the open transaction, so a caught nested failure commits with it. On SQLite and PGlite, other statements wait until it ends and transactions queue; `pg` runs each on its own pooled client, discarding a client whose `BEGIN`, `COMMIT` or `ROLLBACK` failed. A rollback restores instances changed inside, destroys entities created inside and keeps entities deleted inside; a commit destroys those. SQLite and Postgres support it. Where `AsyncLocalStorage` is missing it throws, and `memory()` has none.

  **Driver contract.** orm's `Connection` declares an optional `transaction(fn)`. `@expressive/sql`'s `Connection` implements it over a protected `transact(fn)`, which a driver provides, plus `lock()` and an `idle()` its statements await - a pooled driver overrides both.

- [#22](https://github.com/gabeklein/expressive-orm/pull/22) [`cdf383b`](https://github.com/gabeklein/expressive-orm/commit/cdf383be6f92e34b2b75b3764696855ba83c872f) **Upsert.** `Type.insert(data, { conflict })` writes `ON CONFLICT`. `"update"` overwrites the existing row with every column given, minus the target and `keep`, returns it and settles a loaded instance; `"ignore"` leaves it and resolves `undefined`. `on` names the target - a key or keys, the primary key by default. The memory driver matches.

  **Composite keys.** `id = key(() => [this.account, this.role])` keys an entity by the fields it lists, with no column of its own. `id` is a string - the parts as JSON - typed as a key of their tuple (`Type.Id<T>` takes either), so it compares by value. `get`, `one`, `update` and `delete` take the key or the tuple, the identity map holds it, a part change through `set` or `update` rekeys a loaded instance, and `sync` declares `PRIMARY KEY (...)` - existing tables included. Live rows report a composite id on Postgres and memory. `one()` cannot relate to a composite-keyed class.

  **Driver contract.** `insert(table, data, returns?, conflict?)` takes `Connection.Conflict` (`{ on, update? }` by column). `update` and `remove` take `Connection.Key`, which is a tuple for a composite key; `Change.id` likewise. `Field.parts` lists a composite key's fields.

- [#22](https://github.com/gabeklein/expressive-orm/pull/22) [`a5fe1d2`](https://github.com/gabeklein/expressive-orm/commit/a5fe1d2b7c60a8a5a4485924d6ac50e99719caee) **`sql.now`.** The current time, wherever a date goes: a column `fallback`, an insert or update value, a comparison. In `Query` it renders as the database's clock in the column's own storage - ISO text with milliseconds, epoch ms or seconds, `date`, `time`, `timestamptz`; statics resolve it from the app's clock so settled instances hold the exact value. `fallback: "NOW"` is a deprecated alias, and a new SQLite `timestamp` default is ISO text with milliseconds rather than `CURRENT_TIMESTAMP`'s `YYYY-MM-DD HH:MM:SS`, which reads as UTC.

  **`date.created()` and `date.updated()`.** Date columns defaulting to now; `created` is never overwritten after insert, `updated` is set to now on every update and upsert that doesn't give it. They are `date()` with `{ fixed: true }` and `{ update: sql.now }`, which any column takes. A fixed column is left out of update types and throws if given to `update()` or `set()`; `update` also takes a function, called once per write.

  **`conflict: "replace"`.** An upsert setting every column from the new row - an omitted one to its default or NULL - except the primary key, `date.created` columns and `keep`. An upsert's `update` values apply only on conflict; a new row gets its `fallback`.

  **Writes by query.** `update(where, data)` and `delete(where)` take a query object in place of an id and resolve the rows affected, settling into or destroying loaded instances; an empty query throws. `count(where?)` counts rows. `null` in a query object matches a missing value. In `Query`, `where(table).match({ ... })` adds an `equal` per key.

  **`json()`** reads unparseable text as `undefined` instead of throwing, and `isLike` matches a `json()` column's stored text.

  **`Key<P>`** is exported, and a composite `id` is typed `Key<[number, string]>` rather than `Optional<KeyOf<...>>`.

  **Fallbacks fill on insert.** An omitted column with a `fallback` is written with it by the orm, not left to a database `DEFAULT` - a table created before the fallback existed gets it too. A nullable column defaulting to now can now be added to an existing SQLite table.

  **SQLite enforces foreign keys** on every driver; `bun:sqlite` left them off.

### Patch Changes

- [#22](https://github.com/gabeklein/expressive-orm/pull/22) [`338865e`](https://github.com/gabeklein/expressive-orm/commit/338865e3a62f411801517b02fc04b0c13832fc89) Fixes found adopting an existing SQLite database:

  - SQLite `sync` accepts a primary key column not declared `NOT NULL`, as tables created outside the library usually are.
  - A count `Query` (no selection) resolves the matching row count on SQLite and Postgres; it resolved 0 on SQLite and the affected rows on Postgres.
  - A table joined twice in one `Query`, such as two relations to the same class, is aliased instead of failing with an ambiguous column.
  - `insert({})` writes `DEFAULT VALUES`. An insert per joined row with no values throws a clear error.

- Updated dependencies [[`23f442c`](https://github.com/gabeklein/expressive-orm/commit/23f442c449927b10c9fb9b240eaa5161e6a01672), [`d4ee4e4`](https://github.com/gabeklein/expressive-orm/commit/d4ee4e443867520f8422b4c9b5bb240157ae3449), [`0149fbe`](https://github.com/gabeklein/expressive-orm/commit/0149fbefd67b74f87ac9599b6f9b9bde4935e434), [`338865e`](https://github.com/gabeklein/expressive-orm/commit/338865e3a62f411801517b02fc04b0c13832fc89), [`d4ee4e4`](https://github.com/gabeklein/expressive-orm/commit/d4ee4e443867520f8422b4c9b5bb240157ae3449), [`b9d339f`](https://github.com/gabeklein/expressive-orm/commit/b9d339f65bfdaf9fc68d06e2d4d9b509c86600b8), [`3c9c7a2`](https://github.com/gabeklein/expressive-orm/commit/3c9c7a2737be328077bf4c8c34060b60fbf338ef), [`cdf383b`](https://github.com/gabeklein/expressive-orm/commit/cdf383be6f92e34b2b75b3764696855ba83c872f), [`a5fe1d2`](https://github.com/gabeklein/expressive-orm/commit/a5fe1d2b7c60a8a5a4485924d6ac50e99719caee)]:
  - @expressive/orm@0.13.0
  - @expressive/sql@0.5.0

## 0.4.7

### Patch Changes

- fix: failed to build previous change
- Updated dependencies
  - @expressive/sql@0.4.3

## 0.4.6

### Patch Changes

- 2acdeb2: primary and fields with defaults are now Optional
- Updated dependencies [2acdeb2]
  - @expressive/sql@0.4.2

## 0.4.5

### Patch Changes

- fix schema verification

## 0.4.4

### Patch Changes

- Fix pg init

## 0.4.3

### Patch Changes

- fix bad loader for pg

## 0.4.2

### Patch Changes

- Dynamic import for adapter engines

## 0.4.1

### Patch Changes

- b8b2195: fix: rebuild libraries
- Updated dependencies [b8b2195]
  - @expressive/sql@0.4.1

## 0.4.0

### Minor Changes

- 6f4c66b: Major upgrade: generic Fields

### Patch Changes

- Updated dependencies [6f4c66b]
  - @expressive/sql@0.4.0

## 0.3.0

### Minor Changes

- aa94a15: Generic fields

### Patch Changes

- Updated dependencies [aa94a15]
  - @expressive/sql@0.3.0

## 0.2.2

### Patch Changes

- 3db0a08: bump @expressive/sql

## 0.2.1

### Patch Changes

- expose PGConnection

## 0.2.0

### Minor Changes

- 9720a38: Multiple Updates

### Patch Changes

- 004ebe8: replaced bad test scripts
- Updated dependencies [9720a38]
- Updated dependencies [004ebe8]
  - @expressive/sql@0.2.0

## 0.1.1

### Patch Changes

- cef396d: limit published files to "dist" in package.json
- Updated dependencies [cef396d]
  - @expressive/sql@0.1.1
