# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [0.12.1](https://github.com/gabeklein/orm/compare/@expressive/orm@0.12.0...@expressive/orm@0.12.1) (2025-10-30)

### Bug Fixes

- add 'as const' assertion to orNull and optional constants for better type inference ([46ba8fc](https://github.com/gabeklein/orm/commit/46ba8fc4ba5ab1f7d2893e9238e6831e1c3b4a23))

# [0.12.0](https://github.com/gabeklein/orm/compare/@expressive/orm@0.11.2...@expressive/orm@0.12.0) (2025-10-30)

### Bug Fixes

- ensure date value is properly converted to ISO string format ([5dcf709](https://github.com/gabeklein/orm/commit/5dcf7099ffab5bf72e747fc4b8ba3c654b4a3562))
- replace cached fetch with direct call to Class.one for improved clarity ([05314a4](https://github.com/gabeklein/orm/commit/05314a483cf3d642b1f0e78d86a65d04ac020573))
- update type inference for nullable fields and improve json function return type ([19e37ed](https://github.com/gabeklein/orm/commit/19e37ed6ab4f1c5f321e1414c9247f0f89dc472e))

### Features

- add orNull and optional configurations; export lazy from one module ([511f011](https://github.com/gabeklein/orm/commit/511f011274fe1355408042b0ee5f5567679e4635))

## [0.11.2](https://github.com/gabeklein/orm/compare/@expressive/orm@0.11.1...@expressive/orm@0.11.2) (2025-09-24)

### Bug Fixes

- enhance field value handling to support arrays in query construction ([ff5b4eb](https://github.com/gabeklein/orm/commit/ff5b4eb60c4b8954dc8462179a634932148ae168))
- handle SET values to null ([e3d19cf](https://github.com/gabeklein/orm/commit/e3d19cfd89b0961ead9271691cec79304314708d))

## [0.11.1](https://github.com/gabeklein/orm/compare/@expressive/orm@0.11.0...@expressive/orm@0.11.1) (2025-09-10)

### Bug Fixes

- update property definition to use 'this' context in get function ([b42915c](https://github.com/gabeklein/orm/commit/b42915cd88957471d307d7112f5024b5c1bdff20))

# [0.11.0](https://github.com/gabeklein/orm/compare/@expressive/orm@0.10.3...@expressive/orm@0.11.0) (2025-09-09)

### Features

- implement Type.one(id) caching ([a2dde78](https://github.com/gabeklein/orm/commit/a2dde784c7a778027257492da30705d2f922d784))

## [0.10.3](https://github.com/gabeklein/orm/compare/@expressive/orm@0.10.2...@expressive/orm@0.10.3) (2025-09-09)

### Bug Fixes

- await prepare function in update method for proper data handling ([224b1cb](https://github.com/gabeklein/orm/commit/224b1cb1d0d21560efbfe608ae2fbd409644f238))

## [0.10.2](https://github.com/gabeklein/orm/compare/@expressive/orm@0.10.1...@expressive/orm@0.10.2) (2025-09-08)

### Bug Fixes

- add tests for nullable types ([9030c80](https://github.com/gabeklein/orm/commit/9030c80774116b0fc54f72296bac9c8fb5ab76e2))
- update property definition in get function to use Child class ([125e228](https://github.com/gabeklein/orm/commit/125e22891ee5bd41a158967b693a64e269896a5a))

## [0.10.1](https://github.com/gabeklein/orm/compare/@expressive/orm@0.10.0...@expressive/orm@0.10.1) (2025-09-08)

### Bug Fixes

- update one() function to accept Config<OneToOneField> for nullable parameter ([643b434](https://github.com/gabeklein/orm/commit/643b4347076a3a4b02b4eb8743b2dfb2c8450a0f))

# [0.10.0](https://github.com/gabeklein/orm/compare/@expressive/orm@0.9.1...@expressive/orm@0.10.0) (2025-09-08)

### Bug Fixes

- verify many property ([cf3b908](https://github.com/gabeklein/orm/commit/cf3b9080b8506a31fe4d9a36fc29bf5ad51041b8))

### Features

- implement lazy one() ([e6c7213](https://github.com/gabeklein/orm/commit/e6c72130f0ee100933f134922ec715114337e9f4))
- **orm:** replace config methods with OneToOneField ([a5faf3e](https://github.com/gabeklein/orm/commit/a5faf3e023990920d72df470e00f5497ecadf5c9))
- **tests:** add extended types support and related tests ([0e95e58](https://github.com/gabeklein/orm/commit/0e95e588de74def6ddd8baaacb27511a1d055b40))

## [0.9.1](https://github.com/gabeklein/orm/compare/@expressive/orm@0.9.0...@expressive/orm@0.9.1) (2025-09-08)

### Bug Fixes

- **orm:** exclude get types from required fields on new ([ef32aaf](https://github.com/gabeklein/orm/commit/ef32aaf95e4614d9bf1d6130b65b324c2b7555f8))

# [0.9.0](https://github.com/gabeklein/orm/compare/@expressive/orm@0.8.0...@expressive/orm@0.9.0) (2025-09-08)

### Bug Fixes

- **orm:** refactor constraint building to support async ([4568abd](https://github.com/gabeklein/orm/commit/4568abd50c2643150730e6fcb365cca069b3d10f))

### Features

- **orm:** handle field proxies in updates ([a315be7](https://github.com/gabeklein/orm/commit/a315be79a0458308fa0227bfd6d0f7adc4ef6ca7))
- **orm:** support type fields in query ([3dad689](https://github.com/gabeklein/orm/commit/3dad68903bcbc7c9d676cb70cdcef6968a0684c5))

# [0.8.0](https://github.com/gabeklein/orm/compare/@expressive/orm@0.7.1...@expressive/orm@0.8.0) (2025-09-07)

### Bug Fixes

- **orm:** remove unnecessary second argument from User.new method call in tests ([ae793e6](https://github.com/gabeklein/orm/commit/ae793e67ac4891291ccbaa0b07bcb646728eb092))

### Features

- **orm:** one-fields now support ID, instance and inline create ([9c07aed](https://github.com/gabeklein/orm/commit/9c07aed68a050e600920b5a91882b55b1ff0ebb5))

## [0.7.1](https://github.com/gabeklein/orm/compare/@expressive/orm@0.7.0...@expressive/orm@0.7.1) (2025-09-07)

### Bug Fixes

- **orm:** add preversion script ([f84a6d2](https://github.com/gabeklein/orm/commit/f84a6d2ef404d961cec3a3fe6f19c0db2a683f2b))

# [0.7.0](https://github.com/gabeklein/orm/compare/@expressive/orm@0.6.0...@expressive/orm@0.7.0) (2025-09-07)

### Bug Fixes

- initialize database connection in reset method ([5734b6a](https://github.com/gabeklein/orm/commit/5734b6aa72f2550ec5e913d646a7152896746a17))
- **orm:** inserts do not break on added methods ([413cbbe](https://github.com/gabeklein/orm/commit/413cbbe1ec6cd9586b0df7bd97d486265c591c64))
- overloads for better type inference ([c60da9b](https://github.com/gabeklein/orm/commit/c60da9b87f7a17917f14cf431f8dd199a73273aa))

### Features

- **orm:** add init method to connection for database initialization ([31c345e](https://github.com/gabeklein/orm/commit/31c345eff4de8fae7f3af03a0440696d7a44d0e9))
- **orm:** implement eager one field ([ee3b1ca](https://github.com/gabeklein/orm/commit/ee3b1ca80e005352c1b123f83c1414a1b33771fe))

# @expressive/orm

## 0.34.3

### Patch Changes

- [#1215](https://github.com/gabeklein/expressive/pull/1215) [`ab9d05c`](https://github.com/gabeklein/expressive/commit/ab9d05c53761fc919a2baba95886cef7a53c088e) On a page, a read sent before a row was deleted and answered after no longer brings the row back. `load`, `one` and lists ask again, so a limit is still filled.

  An entity's `set` answered after the page deleted it resolves no keys rather than reject. A `set` or `delete` begun after rejects with `User 1 was deleted.`, as on the server.

- Updated dependencies [[`32d7cb8`](https://github.com/gabeklein/expressive/commit/32d7cb8b9800c9c4b9b04efac87560ef530ee1ca), [`74ca4b6`](https://github.com/gabeklein/expressive/commit/74ca4b6e266308baee089008223330d775058a3d), [`8a5d812`](https://github.com/gabeklein/expressive/commit/8a5d812892dad7eae1aba133ece144d7c3698d2d), [`9d93c49`](https://github.com/gabeklein/expressive/commit/9d93c4984af3d69f6d50c28cd4fc5a46c6dfe80c)]:
  - @expressive/mvc@0.102.2

## 0.34.2

### Patch Changes

- [#1202](https://github.com/gabeklein/expressive/pull/1202) [`f4ec442`](https://github.com/gabeklein/expressive/commit/f4ec4421076523b1d97f21960c5e59b0e0cdaeef) A `date` column refuses a day the calendar doesn't have in the looser numeric forms too - `2027-2-30`, `2027/02/30`, or with a space in front - which were stored as March 2. `date({ datatype: "date" })` keeps a year below 100, such as `0050-01-02`, which was stored as 1950, and takes `2027-02` or `2027` as its first day, which west of UTC was stored as the day before.

## 0.34.1

### Patch Changes

- [#1197](https://github.com/gabeklein/expressive/pull/1197) [`19ef802`](https://github.com/gabeklein/expressive/commit/19ef8027e6083d87161f6c94d87d08e06eb9e78f) A `date` column refuses a day the calendar doesn't have. `2027-02-30` was stored as March 2 by every `date` type, and `2027-13-01` as the next January by `date({ datatype: "date" })`; both now throw as any other bad date does, and a page's request is refused as `invalid`.

- [#1199](https://github.com/gabeklein/expressive/pull/1199) [`ee5182a`](https://github.com/gabeklein/expressive/commit/ee5182ae8a18983aa8da493ec9e8c0f706ad13a7) On a page, a save answered late no longer takes back a newer change. Each answer carried the whole row and was applied as it came, so of two quick saves to different fields - a status, then a priority - the first answer arriving last showed the old priority until a reload. A field now keeps its own latest save, and everything else, such as `date.updated()`, follows the latest request. The same holds for a read that was sent before a save and answered after it. A column the server sets follows the save sent last, not the one the server took last.

## 0.34.0

### Minor Changes

- [#1175](https://github.com/gabeklein/expressive/pull/1175) [`e5625f6`](https://github.com/gabeklein/expressive/commit/e5625f67e1c6a7a489692aebf8fcd1dbdefb6803) A getter without a setter on an entity is no longer typed as a column. `insert`, `new`, `update`, `set`, filters, query rows and `Query` tables leave it out, as they already did at run time. A column declared `readonly`, other than `id`, is left out too - drop the modifier.

- [#1176](https://github.com/gabeklein/expressive/pull/1176) [`90be870`](https://github.com/gabeklein/expressive/commit/90be870700cc6f5a383bd7f97f40e707c56ef77a) `insert`, `new`, `update` and `Query` writes throw for a key that isn't a column, naming it - before, its value was dropped. A key whose value is `undefined` is still ignored, and `entity.set` still skips such keys.

- [#1168](https://github.com/gabeklein/expressive/pull/1168) [`c6c975b`](https://github.com/gabeklein/expressive/commit/c6c975b99053efb9f32b51bb838392e5451c3fa8) Run `update` hooks for an upsert that lands on an existing row, after its `insert` hooks. They were skipped, so a browser free to choose an id could change a row past a check or a history kept in an `update` hook.

### Patch Changes

- [#1172](https://github.com/gabeklein/expressive/pull/1172) [`5e2a159`](https://github.com/gabeklein/expressive/commit/5e2a159a7547666f618a8e7c16d64fd887d0e9fb) Throw each time a class whose fields can't be read is used, as with two on one column. Only the first use threw, and later ones went on without the rest of its fields.

- [#1173](https://github.com/gabeklein/expressive/pull/1173) [`ed8b1f7`](https://github.com/gabeklein/expressive/commit/ed8b1f7f3322cccf0bd6081fb47f140fba114cc2) Say how to read a relation's id, as `columns.author`, in the error for a second field on its column.
- Updated dependencies [[`bfe3e21`](https://github.com/gabeklein/expressive/commit/bfe3e21f392d83fc80ea65be789608fc7659f43c)]:
  - @expressive/mvc@0.102.1

## 0.33.0

### Minor Changes

- [#1154](https://github.com/gabeklein/expressive/pull/1154) [`2fa8d88`](https://github.com/gabeklein/expressive/commit/2fa8d885c307a76e6074b479adb71245c0a4d906) A statement begun in a transaction after its function settled throws. It ran on the connection's own handle before, past the transaction and any row security set in it. So does one called inside without `await` and not yet sent by then. Where nobody awaits it, a Node server `@expressive/dev` or `/web` builds or runs in development logs it; any other process ends on the unhandled rejection. It also covers a background task or timer started inside, and a query in a stream, async generator or `Response` the function resolves to. Await it inside, or start it outside. Live rows are unaffected.

- [#1149](https://github.com/gabeklein/expressive/pull/1149) [`8130a31`](https://github.com/gabeklein/expressive/commit/8130a3175fc0b3ed004ce8c1d0b60f5e2017f984) Two classes whose keys or names come to the same table, such as `Ta` and `ta`, throw as the second is bound or first used. They shared the table silently, each reading the other's rows - mostly on a minified page, whose class names are one or two letters. Bind them by different keys, `Memory.new({ User, Post })`, or set `static table` on one to share it on purpose. Two classes of one name used under one `Memory.new()` throw too, as where tests each declare a `User` but share the connection - make a connection per test.

### Patch Changes

- [#1156](https://github.com/gabeklein/expressive/pull/1156) [`c34052c`](https://github.com/gabeklein/expressive/commit/c34052c11d35fe71209baa97f447dc56d858c90a) A statement refused after its session ended no longer ends the server when nobody awaits it. The built Node server, a `server.ts` using its listener, and `expressive dev` log it instead, naming its class and kind on a SQL driver. Awaiting it still rejects, and any other unhandled rejection is left to the runtime, which by default ends the process.

- [#1155](https://github.com/gabeklein/expressive/pull/1155) [`07ceb7d`](https://github.com/gabeklein/expressive/commit/07ceb7d3d241f70563a495d4a7b1000e7a25d938) `db.transaction(() => next())` in `handle` or a gate rolls back when a gate, route or call below throws. Its writes were committed before, as the throw reached the transaction as an error reply. The client gets the same reply as before. A query in the transaction after that throws. A thrown `Redirect` still commits, and so does a returned `Response`, whatever its status.

## 0.32.0

### Minor Changes

- [#1098](https://github.com/gabeklein/expressive/pull/1098) [`e4b7981`](https://github.com/gabeklein/expressive/commit/e4b7981feaccedaf85fa46ab2909b8e4edfd4155) A `bigint` number past `Number.MAX_SAFE_INTEGER` either way throws `Value ... out of range for bigint.` before it reaches the database, in a write or a filter. JavaScript can't hold it exactly, and under Node a SQLite row holding one could no longer be read. Keep larger ids as `str`.

  On SQLite an integer past that limit throws for `numeric` and `decimal` too. `sync(true, true)` refuses to convert a column to `bigint`, or on SQLite to any integer, `numeric` or `decimal`, while a value is past it.

- [#1129](https://github.com/gabeklein/expressive/pull/1129) [`e1132c3`](https://github.com/gabeklein/expressive/commit/e1132c31e03cd06104aeb9ff50585e5997be5c14) A session given a client ends once its function settles, and a statement begun in it after that throws.

  Such work kept the client. Where a pool had lent it to another request by then, it read that request's rows, or every row between requests. Await everything inside the session, keep it open until handed-over work settles, or run that work in its own: `db.session(work, client)`. A transaction still open as the session ends rolls back before `session` resolves; a statement already sent finishes. Sessions without a client are unchanged.

- [#1075](https://github.com/gabeklein/expressive/pull/1075) [`de5bea3`](https://github.com/gabeklein/expressive/commit/de5bea35e2792011e612afa5741af6c46d8ff83c) Security: `one()` throws when its filter holds `undefined`, on a class, a list and a page, a list's own filter and a relation's fields included. It dropped the condition, so `User.one({ email: undefined })` gave the newest user - someone else's account, in a sign-in or password reset.

  Leave out a condition which doesn't apply. `where`, `query` and `count` still drop `undefined`.

- [#1069](https://github.com/gabeklein/expressive/pull/1069) [`9eb1a57`](https://github.com/gabeklein/expressive/commit/9eb1a5760c5085d49e08394fd6e8ed167a170e75) A `date({ datatype: "date" })` column keeps its day on a page in another time zone than the server. An entity class imported from a server module sent it as the instant of the server's midnight, so a page west of the server showed the day before, and a day picked east of it was stored as the day before. Reads, writes, filters, `Query` and entities a function returns now carry the day as `YYYY-MM-DD`, read as local midnight on each side, as `Remote` already did.

  `toJSON()` of an entity gives such a column as `YYYY-MM-DD` instead of a Date - on a page too, so a server function given an entity gets the day as a string.

- [#1060](https://github.com/gabeklein/expressive/pull/1060) [`0539e1f`](https://github.com/gabeklein/expressive/commit/0539e1f68ad9446f2256d020bd5cc42d5247a3b4) A page can hold lists of an entity class it imports from a server module. `where()`, `count()` and `many()` relations work there as on the server: `await claim.statuses` loads, `claim.statuses.insert()` fills the key and adds the entity, and a component follows both. The related class's own `read` and `write` rules decide which rows, whether the page imports it or not.

  This lets a request read and write a class that only a `many()` relation leads to, by its rules and without its folder's gate, as a `one()` relation already did. Check that no `write` rule of such a class counts on a gate.

  An entity inserted through a list is placed by every order the list has. It used to go first when there was more than one.

  A list whose load fails gives a reader its error. A component or effect reading it used to ask again without end.

- [#1086](https://github.com/gabeklein/expressive/pull/1086) [`7013aa5`](https://github.com/gabeklein/expressive/commit/7013aa5186e7f209318550d91b25973e219c4ce4) A client's delete of a row others still refer to is refused with the code `referenced` instead of `failed`, so a page can say why. It covers `Remote` and entity classes imported from a server module, on SQLite and Postgres.

  For an imported class this is a refusal like `denied`, answered without a server error, so it no longer appears in the server's log.

- [#1103](https://github.com/gabeklein/expressive/pull/1103) [`85bd618`](https://github.com/gabeklein/expressive/commit/85bd618dc31b847029b5c6ebaf75f9770b6fd7ce) A delete of a row others still refer to rejects with the same `code`, `referenced`, on the server as on a page - by id, filter, entity or `Query`, on SQLite and Postgres. The driver's error, which it used to throw, is now its `cause`: code matching `23503` or `FOREIGN KEY constraint failed` on a delete should check `code` instead.

- [#1053](https://github.com/gabeklein/expressive/pull/1053) [`fd5a9aa`](https://github.com/gabeklein/expressive/commit/fd5a9aa9b321821ebb832d3bd9d18a02cd8f87e7) A client's update or delete of a row outside the class's `write` filter is refused as `denied`, and its entity keeps its values and stays alive. Before, the row was left unchanged but the write resolved, so the entity showed the edit or was destroyed. Under a filter, an id with no row gets the same refusal, so a caller can't tell a row it may not write from one that doesn't exist - a repeated delete under a filter now rejects too.

- [#1070](https://github.com/gabeklein/expressive/pull/1070) [`b4b5571`](https://github.com/gabeklein/expressive/commit/b4b5571babc77e5d24922b3b7c896cb30ddc715b) A `read` or `write` rule may return a list of filters, allowing the rows any of them matches: `[{ owner: user }, { shared: true }]`. `true` in a list allows every row, and falsy entries are skipped. An update must leave the row inside the rule.

  Breaking for drivers: `Connection.select` may get `["", "OR", lists]`, matching rows that match all of any one list, and `joins` may hold a group of conditions. A driver that ignores an op it doesn't know would return rows outside the rule - throw instead.

- [#1068](https://github.com/gabeklein/expressive/pull/1068) [`3eb282b`](https://github.com/gabeklein/expressive/commit/3eb282b0738bced6c582601d59801a54f5c181ae) `Type.insert` on a page resolves the stored row, frozen, as its type says and a server does - it used to resolve an entity, whose relations read as entities where the type gave an id. For the entity, insert through a list: `Note.where({ owner }).insert({ text })`.

  A page's writes and filters take a row as a relation, as a server does: `Note.insert({ author: await Author.insert({ name }) })`.

- [#1138](https://github.com/gabeklein/expressive/pull/1138) [`bef6b9b`](https://github.com/gabeklein/expressive/commit/bef6b9b79864ecce9599ca926c51e1ee167c774a) An entity whose class name ends in `$` and a number, as a bundler leaves on a clash, throws instead of using a table of that name. Give it `static table`, or bind it by key: `Connection.new({ Event })`. An earlier build may have left rows in a table such as `event$1` - move them to the one you name. A class with no name, such as `export default class extends Type`, throws too.

  On SQLite and Postgres, `sync` refuses table `event` while one such as `event$1` exists. Move its rows and drop it, rename it, or bind the class it belongs to.

- [#1139](https://github.com/gabeklein/expressive/pull/1139) [`36b08dc`](https://github.com/gabeklein/expressive/commit/36b08dcaf23cc9fbae665474dffcd51056d70d68) A stream that leaves a database session given a client no longer queries on the connection's own handle, past that client and any row security set on it.

  - A `Response` a gate, route or fetch handler builds has its body read in the session open around it, as a returned stream already was. A query in it runs on the session's client, or throws once the session has ended, which breaks off the reply.
  - `db.session(fn, client)` reads a `ReadableStream`, async generator or streaming `Response` that `fn` resolves to in that session, so a query in it throws. **Breaking:** one that queried after `fn` returned it must query first, or keep `fn` open until it ends - `settle(next())` in an app's `handle` does.

  Not caught: a stream that leaves through an outer variable, inside another object, or from `db.transaction` outside such a session - and a handler of Bun's `HTMLRewriter`, which Bun runs in no session.

  Such a `Response` is a new one, sent in chunks, without the `Content-Length` a runtime adds for a body it knows; one you set is kept, except on Workers. Replies outside a session given a client, `fetch`ed ones returned as they are, and files from `assets` are untouched.

  In a session given a client, and under `settle` there, bytes are read in larger chunks where the runtime allows, up to 256 KB on Node and Workers. Workers gave 4 KB, which made large replies slow.

  A gate that answers with a stream in place of one from below also releases its request's scope now.

- [#1138](https://github.com/gabeklein/expressive/pull/1138) [`bef6b9b`](https://github.com/gabeklein/expressive/commit/bef6b9b79864ecce9599ca926c51e1ee167c774a) **Breaking:** a `Memory` that saves its rows - a file, an IndexedDB database or an adapter - refuses a class with neither a key nor `static table`. It named the class's table after the class, and a minified page renames its classes, so after the next build it read an empty table. Bind by key: `Memory.new({ Note }, "notes")` in place of `Memory.new([Note], "notes")`.

  A class that was not minified keeps its rows, as `{ Note }` names the same table, `note`. Rows a released minified page already saved stay in the store under the old short name, such as `hh`, and are not moved. To keep them, look the name up in the browser's IndexedDB while that release is live, and give the class that `static table`.

- [#1055](https://github.com/gabeklein/expressive/pull/1055) [`58b5eb1`](https://github.com/gabeklein/expressive/commit/58b5eb1ffc1c5e0d87b40d6d57fa0fb332843635) `await entity.set(patch)` resolves the columns it wrote that changed while the write ran, whichever settles them first - the write or its live-row notification, which left it resolving none. Computed properties are no longer among them. Classes a client build stands in for do the same.

### Patch Changes

- [#1094](https://github.com/gabeklein/expressive/pull/1094) [`62b9c18`](https://github.com/gabeklein/expressive/commit/62b9c18bb6ad154be95a7f96f43318ae76fe7f9c) Prepare connections and `Type.on` hooks for a dev server which replaces them on an edit: a replaced connection frees its classes and closes its handle, an open transaction on it fails and rolls back, rows of `Memory`, in-memory SQLite and in-memory PGlite pass to the one taking its place, and hooks registered by a module can be removed when it runs again.

- [#1127](https://github.com/gabeklein/expressive/pull/1127) [`30d548a`](https://github.com/gabeklein/expressive/commit/30d548a7bb8a60d8c2e5829e3245edd64d0051ab) `Memory` gives rows stored before their class gained a column that column's `fallback`, loaded from a store or kept through an edit in dev.

- [#1055](https://github.com/gabeklein/expressive/pull/1055) [`58b5eb1`](https://github.com/gabeklein/expressive/commit/58b5eb1ffc1c5e0d87b40d6d57fa0fb332843635) A `Query` insert on `Memory` fills the defaults of columns it leaves out, as SQL does.

- [#1050](https://github.com/gabeklein/expressive/pull/1050) [`8246fc6`](https://github.com/gabeklein/expressive/commit/8246fc676586b8d5a96120f20125135befb3dfb8) A page's update, delete or upsert held to a `write` rule's filter carries the filter in the write itself. Before, the row was checked first and written by id after, so one that left the rule in between - given to another owner, say - was still written. It is now left alone, and the write refused as `denied`.

  A driver without `prepare` refuses such a write as `failed`.

- [#1128](https://github.com/gabeklein/expressive/pull/1128) [`c3503d6`](https://github.com/gabeklein/expressive/commit/c3503d66f1fad89969b49c2daf332bc94e558baa) A query runs in the transaction and session it was made in.

  - `db.session(() => User.query(), client)` ran on the connection's own client instead of `client`. It did wherever `fn` returned a query rather than awaiting it.
  - On Bun, a transaction hung for good at `count()`, or where its async function returned a query after awaiting something else.
  - A query made in a session with a client, and first awaited after it ended, throws. It ran on the connection's own client.

- Updated dependencies [[`6665fc1`](https://github.com/gabeklein/expressive/commit/6665fc1dec72399307bb525b2c41c1b666ff4ce6), [`f8b9eb3`](https://github.com/gabeklein/expressive/commit/f8b9eb32226a0856019abe36bf3c94d786dada11), [`cae7507`](https://github.com/gabeklein/expressive/commit/cae7507e5410c660a7ec0ba62dd6ce59931055d1), [`63d315a`](https://github.com/gabeklein/expressive/commit/63d315ab70fe86b34717971b260a8c8ff8aa7277), [`aaef3bf`](https://github.com/gabeklein/expressive/commit/aaef3bf2c181af5bae71f63f8f61395c0b1a5bab), [`837b025`](https://github.com/gabeklein/expressive/commit/837b025ca9ce97867666f9f40ccf87a994a95588), [`a5ece0e`](https://github.com/gabeklein/expressive/commit/a5ece0e1c062fc30384043c2337b301e860e6a1c), [`f443126`](https://github.com/gabeklein/expressive/commit/f443126571924f204fe1d67d8097108ca16317a7), [`865511f`](https://github.com/gabeklein/expressive/commit/865511ff006e7a43523e426d581fa6f3f937ee8b), [`755e2cf`](https://github.com/gabeklein/expressive/commit/755e2cf04bee57faa6b2537278b4bf2c603080cf), [`efb0475`](https://github.com/gabeklein/expressive/commit/efb047574cfdb32d51c37f6ddbd6547937e27f33), [`a74392e`](https://github.com/gabeklein/expressive/commit/a74392e213ac7e3bde184ad5f7d86bc0130b6aed)]:
  - @expressive/mvc@0.102.0

## 0.31.0

### Minor Changes

- [#1029](https://github.com/gabeklein/expressive/pull/1029) [`464555c`](https://github.com/gabeklein/expressive/commit/464555c7ccc3d46de6e3006a024c53ef27eac1c7) **Breaking:** `static subset` is removed. A class that has one throws when it is bound or first used, rather than reach the whole table; a page asking for it gets `Request failed.` In its place:

  - `User.where({ role: "admin" })` reads those rows, and its `insert` fills `role`.
  - A `read` and `write` rule returning the same filter holds a page's requests to them. A rule never fills an insert - the page sends the value, or the field has a fallback.
  - `many(Post, "author", { draft: true })` filters a relation's list.

  A `Query`, a `one()` relation and `get(id)` have no filter of the class to apply - give a `Query` its own condition. A hook registered on a subclass sharing its parent's table runs for every row of it - check the row in the handler.

- [#1000](https://github.com/gabeklein/expressive/pull/1000) [`e1a925e`](https://github.com/gabeklein/expressive/commit/e1a925e030297a57ced1ab174786838a7bf640c5) An entity sent as JSON - returned from a server function, or given to `Response.json` or `JSON.stringify` - goes as its new `toJSON()`: its columns, less any marked `internal` or `{ read: false }`, an empty one as `null`, with a relation as its id. Before, it carried every column, every other property, and each related entity already loaded, whole.

  Return a related entity beside it to send both, or override `toJSON()`. A row, as `query` and `insert` give, and a copy, as `{ ...entity }`, still carry every column. A property named `toJSON` or `columns` now throws - rename it; `{ column }` keeps a column's name.

- [#1023](https://github.com/gabeklein/expressive/pull/1023) [`3462642`](https://github.com/gabeklein/expressive/commit/3462642e637a7e8f83d2ab74bd0115078e51a5c8) A filter no longer reaches rows it doesn't name.

  - A filter naming a related row that doesn't exist matches nothing on every driver, `notEqual` and `notIn` included; `isIn` still matches by the rest of its list. Before, on `Memory`, `notEqual({ name: "Nobody" })` matched every row with a value, and `update` or `delete` by `{ editor: { name: "Nobody" } }` wrote the rows with no editor; on SQLite the read failed, and on both SQL drivers a write by a required relation threw.
  - A property which isn't a column throws, even as `undefined`: `User.nmae isn't a column, so a filter can't name it. To match an entity, give its id.` Before, a read ignored it and returned every row. An entity given as the filter itself throws this way when its class has a getter or any other property which isn't a column - give `{ id: user.id }`. On a page, a property the server doesn't share is refused before a request is sent, with the server's own message.
  - An order given only for a column the filter fixes to one value falls back to the newest first. Before, `User.query({ role: ["admin", desc()] })` read in no set order. Paging no longer needs such a column in the row it resumes after, so `{ editor: [null, asc()] }` can be read in batches.
  - Of two orders on one column the first holds. Before, `User.query({ name: [asc(), desc()] }, 2)` could repeat a row and skip another on SQL, and `User.where({ name: asc() }).query({ name: desc() })` read in opposite orders on `Memory` and SQL.
  - `Remote.handle` no longer takes a class for exposed, or a key part for given, by a name every object has, such as `toString`.

- [#1001](https://github.com/gabeklein/expressive/pull/1001) [`3d51b20`](https://github.com/gabeklein/expressive/commit/3d51b20e15076bb57c36a61e5a4bfec0adb958da) An entity a server function returns arrives on the page as the entity a `load` would give - the same instance if one is loaded, with `set` and `delete` working. It is a plain row where the page never uses the class, or the caller is refused its schema.

- [#1033](https://github.com/gabeklein/expressive/pull/1033) [`44ed207`](https://github.com/gabeklein/expressive/commit/44ed2073e9fcd9468ada0e3243dde8cfcc52c605) An order puts missing values last ascending and first descending on every driver, as Postgres does. On SQLite and `Memory` they move to the other end. SQLite needs 3.30 or later to order by a column which can be null. A driver of your own must sort the same way, in `select` and `prepare`.

  Paging by a nullable column reads every row. Before, `for await (const batch of User.query({ nick: asc() }, 2))` left out the rows without a `nick`, with no error, or threw, by the driver. A list ordered by one column places an inserted row without a value where a read would.

  An order by a composite key's own columns holds with a `limit`. Before, on SQLite and Postgres, `Pair.query({ a: asc(), b: desc() }, 2)` read `b` ascending.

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

- [#942](https://github.com/gabeklein/expressive/pull/942) [`f08f8d3`](https://github.com/gabeklein/expressive/commit/f08f8d326fd85408109c9357a2d94e9f87e6065f) A class's `protected static read` and `write` are the rules for who may read and write it through `Remote.handle`.

  - Each is called per request, returning `true`, a filter or nothing - an empty filter refuses; `write` receives the operation. A filter joins reads, refuses an insert whose row falls outside it, and limits updates and deletes by id to rows inside it. An update or upsert may write a property a filter names only with a value matching it.
  - A filter's type names the entity's own properties and `id`, no longer the members every `Type` has.
  - A read or write a rule refuses rejects with a new `Remote.Error` code, `denied`.
  - Breaking: `Remote.handle` serves a class by these rules, and one with neither is not served. Give it `protected static read(){ return true }` and `protected static write(){ return true }` to keep serving it whole.
  - `Memory` no longer treats a missing or `null` conflict key as a match on upsert, as SQL doesn't.
  - `Memory` rejects an insert whose id is already taken, as SQL does.
  - An upsert whose conflict key is empty in the row to write is sent as a plain insert.
  - Breaking: `Remote.handle` refuses an upsert whose conflict target isn't the id - every part of a composite key - or one `unique` property, as `invalid`.

### Patch Changes

- [#1010](https://github.com/gabeklein/expressive/pull/1010) [`048798d`](https://github.com/gabeklein/expressive/commit/048798d7e8ae48ae395ed4231369ca59ad59bb27) Fix `Query` conditions SQLite and Postgres dropped or loosened, matching more rows than asked for - `update` and `delete` included.

  - A condition between two columns of the first table, or of the table written to, now filters: `where(item.a).equal(item.b)`. Before, the statement ran without it.
  - So does one between any two tables, whichever is written or added first.
  - A group of alternatives followed by another condition is parenthesized: `(a OR b) AND c`. Before, it ran as `a OR (b AND c)`.
  - An insert from joined tables keeps its joins.
  - An `update` with both a join and a filter runs. Before, it was a syntax error. One through a left join throws - it ran as an inner join.
  - On `Memory`, a comparison to an empty column, a `null` argument or an empty computed value matches nothing, as in SQL. A literal `null` still matches an empty column.
  - On `Memory`, an `update` or `delete` of a left-joined table writes the rows matched. Before, an unmatched one made it throw.

- [#1022](https://github.com/gabeklein/expressive/pull/1022) [`a56303a`](https://github.com/gabeklein/expressive/commit/a56303ac95a1539c245c689978d5305bafbab74f) A filter matching a relation by nothing throws. `{ author: { name: undefined } }` picked whichever author came first, usually the newest, so a read, `count`, `update` or `delete` reached that author's rows. So did `{}`, an undefined `id`, a property the class doesn't have, and an order alone.

  At the top level of a filter, `undefined` still drops its condition.

  A filter is its own properties, inherited ones ignored, wherever it is read: a write by `Object.create({ title: "a" })` throws. Before, one was checked but not applied, so the statement ran without it.

- [#1018](https://github.com/gabeklein/expressive/pull/1018) [`a82d35b`](https://github.com/gabeklein/expressive/commit/a82d35b0afb5c0c54599cb31a0b6bee69d15924a) A failed `Type.get(id)` that is awaited only rejects. It was also thrown as an uncaught error, ending a node process whose caller caught the rejection.

  - Not awaited before it fails, it is still reported. A `Model.on({ catch })` hook no longer sees an awaited one; a hook on the entity's own class does.
  - An unawaited `get` or `Type.new` failure is reported even when an awaited one failed with the same error object.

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

- Updated dependencies [[`e65dee8`](https://github.com/gabeklein/expressive/commit/e65dee88b09694731d2a90cb3e0944005894b52d), [`1f7477a`](https://github.com/gabeklein/expressive/commit/1f7477a085f2f2db694b7bb7779ca2a9aeacc068), [`77c4814`](https://github.com/gabeklein/expressive/commit/77c481450ac1ee9f7964552b8dea2f61d1eeb7d4)]:
  - @expressive/mvc@0.101.0

## 0.30.0

### Minor Changes

- [#938](https://github.com/gabeklein/expressive/pull/938) [`0a8c3c9`](https://github.com/gabeklein/expressive/commit/0a8c3c9e7bef00c59a05ab9cd58491c85b81a551) `Class.on(handler)` takes hooks around a class's writes, beside Model's lifecycle stages.

  - `insert`, `update` and `delete` hooks run before a write by id and may cancel it; a function one returns runs after. They cover the class and every class extending it, on whichever connection binds it.
  - Breaking: `connection.before` and `connection.after` are removed. `db.before(Upload, { delete(row){ ... } })` becomes `Upload.on({ delete(row){ ... } })`, and `db.after(Upload, { delete: row => bucket.delete(row.path) })` becomes `Upload.on({ delete(row){ return () => bucket.delete(row.path) } })`.

## 0.29.0

### Minor Changes

- [#141](https://github.com/gabeklein/expressive-orm/pull/141) [`0969fed`](https://github.com/gabeklein/expressive-orm/commit/0969fed99858f39e489a865ef1e455b6a0e89b17) `one(false)` resolves the first entity or `undefined`, without a filter - on a class, a `where` list and a `many()` relation. It is `one(undefined, false)`: `await claim.claimants.one(false)`.

- [#143](https://github.com/gabeklein/expressive-orm/pull/143) [`056d052`](https://github.com/gabeklein/expressive-orm/commit/056d05264e136726be313877a798045e83280640) A loaded `many()` relation selects again when an effect or component starts reading it and nothing else is. It shows the members it has, then updates in place - rows written elsewhere join and rows no longer matching leave. Re-renders, further readers, reads outside an effect and a reader within a second of the load select nothing.

## 0.28.0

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

## 0.27.0

### Minor Changes

- [#115](https://github.com/gabeklein/expressive-orm/pull/115) [`78bcdba`](https://github.com/gabeklein/expressive-orm/commit/78bcdba0672126ccddada3807d9a7b06a0aae3e1) Breaking: a field's datatype is `datatype`, not `type`, so "type" names only an entity class. Declare it as `str({ datatype: "varchar", length: 255 })` and read it as `field.datatype`; `sql.*` shorthand is unchanged. Each helper's `Types` interface is `Datatypes` and `DataType` is `Datatype` - `str.Datatypes`, `num.Datatype`. A `Connection.Codec` lists `datatypes` and renders its schema type with `storage(field)`, applied by `_storage`.

- [#119](https://github.com/gabeklein/expressive-orm/pull/119) [`53bfb7e`](https://github.com/gabeklein/expressive-orm/commit/53bfb7eb87a372e086793fde9376fa43d71c2a07) Peer `@expressive/mvc` `^0.100.0`, the current line. Upgrade mvc alongside.

## 0.26.0

### Minor Changes

- [#116](https://github.com/gabeklein/expressive-orm/pull/116) [`85cb55e`](https://github.com/gabeklein/expressive-orm/commit/85cb55ec8fb23a1e294db32a2d2f61565c12c4c8) Peer `@expressive/mvc` `^0.99.0`, the current line. Upgrade mvc alongside. Entity `set()` drops the `set(key, config)` overload, as mvc 0.99 does - listen for an entity's destroy with `set(null, callback)`.

## 0.25.1

### Patch Changes

- [#105](https://github.com/gabeklein/expressive-orm/pull/105) [`48c2630`](https://github.com/gabeklein/expressive-orm/commit/48c2630de52e7264ce391d34fb7401afa1a20a14) A destroyed entity leaves the identity map: `get(id)`, `load`, relations and view reuse no longer return it, and the next `get(id)` selects again. `entity.set(patch)` writes nothing when the patch names no column with a value, so `set({})` or a patch of unknown keys no longer writes `update` columns such as `date.updated()`.

## 0.25.0

### Minor Changes

- [#106](https://github.com/gabeklein/expressive-orm/pull/106) [`0e12269`](https://github.com/gabeklein/expressive-orm/commit/0e1226976e7c0f5aba77d04b463c78b376a88cb2) Breaking: the `rows()` relation is now `many()`, and its type `Rows` is `Many`. Rename the import and each call - arguments and behaviour are unchanged.

- [#110](https://github.com/gabeklein/expressive-orm/pull/110) [`6ee5eec`](https://github.com/gabeklein/expressive-orm/commit/6ee5eec11c0d390e10b5ff3138ee909de9cb14cd) Peer `@expressive/mvc` `^0.97.1`, the current line. Upgrade mvc alongside.

## 0.24.0

### Minor Changes

- [#104](https://github.com/gabeklein/expressive-orm/pull/104) [`6ab19e0`](https://github.com/gabeklein/expressive-orm/commit/6ab19e07b62924febeeddbb0a6c06218bab40e14) Peer `@expressive/mvc` `^0.96.0`, the release `@expressive/ui`'s `form` builds on. Upgrade mvc alongside.

- [#102](https://github.com/gabeklein/expressive-orm/pull/102) [`37153ce`](https://github.com/gabeklein/expressive-orm/commit/37153ce6646b28f8b790fb62a0a675ccfd170b7b) Entity types count a property as a column only when its value is a primitive, a `Date`, a related entity, `unknown`, or a `Field.Object<T>` - new, the type `json<T>()` now returns (bare `json()` stays `unknown`, and a nullable `T` keeps its `null`). A child model, a form or another non-column member no longer appears in `Insert`, `Columns`, `Compat` or a `Query` table, so `Type.new` and `insert` stop requiring it and query rows stop claiming it.

  Breaking for custom field helpers: one typed as an array, a plain object, or a union with one is no longer counted as a column unless it types its value as `Field.Object<T>`.

- [#94](https://github.com/gabeklein/expressive-orm/pull/94) [`ef6d021`](https://github.com/gabeklein/expressive-orm/commit/ef6d021a19f49cd45b72684ad92ed5d840ccb5d4) A subclass that declares no fields of its own is a view on its parent's table: it reads and writes the parent's rows, `get(id)` builds it without a select from a row loaded or still loading through the parent or another of its views (not for a `subset` class), and every write or delete - instance or static, by id or filter, upserts and `load` included - settles or destroys each loaded instance of the row, whichever class loaded it.

  Breaking: such a subclass no longer defaults to a table named after itself. Give it `static table` to keep one. A parent holding only statics, such as a shared `connection`, still isn't a table, and a class listed in `Connection.new` is never a view - listing one beside the class it views throws unless it sets `static table`. A subclass's inherited `rows()` now resolve the parent's relation instead of throwing.

## 0.23.0

### Minor Changes

- [#95](https://github.com/gabeklein/expressive-orm/pull/95) [`7af88eb`](https://github.com/gabeklein/expressive-orm/commit/7af88ebb7c54500cf050327d81d07c7d2fa43b5a) Breaking: a `rows()` relation's `insert` returns the entity, as `Type.new` does with the foreign key filled, instead of the stored row. It is usable at once and resolves when awaited; read `entity.columns` for the row.

## 0.22.0

### Minor Changes

- [#82](https://github.com/gabeklein/expressive-orm/pull/82) [`7c69ac6`](https://github.com/gabeklein/expressive-orm/commit/7c69ac699a94f3586b20db5cff161f1298640692) Add `connection.session(fn, client?)` - runs `fn` with its own identity map, so `get` reads rows afresh where other processes write the database, and hands drivers a per-call client. Code outside a session keeps the process-wide identity map.

### Patch Changes

- [#81](https://github.com/gabeklein/expressive-orm/pull/81) [`dd1d90c`](https://github.com/gabeklein/expressive-orm/commit/dd1d90c006305e824e1b48f75585856460b16561) Declare the packages free of side effects, so a bundle importing only entities from `@expressive/sql` or `@expressive/postgres` drops SQLite, Postgres and `sql-formatter` - it matches importing the same names from `@expressive/orm`.

## 0.21.1

### Patch Changes

- [#78](https://github.com/gabeklein/expressive-orm/pull/78) [`3a60a89`](https://github.com/gabeklein/expressive-orm/commit/3a60a895b1e2418fec9d4b41dfbd18b74a9dfb7b) SQLite stores a `timestamp` as INTEGER epoch milliseconds again, and the connection chooses: `SQLiteConnection.new(types, source, { timestamps })` takes `"ms"` (default), `"seconds"` or `"iso"` (ISO 8601 UTC text). `sql.now` in a `Query` or comparison, and a `fallback: sql.now` column default, render in the connection's storage, so `lessThan(sql.now)` and `date.created()` are right on an integer column. `sync`, `plan` and `expressive sql check` refuse a timestamp column declared the other way - INTEGER under `"iso"`, TEXT under `"ms"` - naming the option that keeps it, where before they reported plain type drift and `sync --force` would cast epoch numbers to unreadable text. `date` and `time` types stay text. Published packages now include `CHANGELOG.md`.

  **Breaking:** a SQLite or D1 database created by 0.6 through 0.11 keeps timestamps as ISO text; `sync` now refuses it until you pass `{ timestamps: "iso" }` or migrate the columns.

## 0.21.0

### Minor Changes

- [#73](https://github.com/gabeklein/expressive-orm/pull/73) [`4c19f4b`](https://github.com/gabeklein/expressive-orm/commit/4c19f4b25a643b3e5526bd7552ffcd3545ff0809) `Remote` requests carry a format version, `v: 1`, and `Remote.handle` refuses with a `Remote.Error` whose `code` says why: `version`, `malformed`, `unknown`, `invalid` or `failed`. Failures past validation still read `Request failed.`, with the original as `cause`; errors thrown by `check` pass through.

  **Breaking:** a server on this version refuses requests without `v` - those from a 0.20 `Remote` client - with code `version`. Update client and server together.

## 0.20.0

### Minor Changes

- [#69](https://github.com/gabeklein/expressive-orm/pull/69) [`b9a1b16`](https://github.com/gabeklein/expressive-orm/commit/b9a1b164559577122bb9f1b134f9b4792dcecadd) A class bound as an object - `Connection.new({ User, Post })` - takes its default table name from its key, in snake case. Keys survive minification where class names don't, so a bundled app keeps its tables without `static table`. An explicit `static table` still wins, and an array binds as before. A class listed twice now throws.

  **Breaking:** an object whose key differs from the class name - `{ users: User }` - now reads and writes table `users` where it used `user`. `sync` would create the new table empty. Set `static table = "user"` to keep the old one.

- [#70](https://github.com/gabeklein/expressive-orm/pull/70) [`7adc7a0`](https://github.com/gabeklein/expressive-orm/commit/7adc7a034d0fc4d6e5d7a9eee8f54ff63df69495) `Remote` - a connection forwarding every read and write through a function you give it, to `Remote.handle(connection, options)` on a server. Requests name classes by the key they are bound under and fields by property, never table or column, so the server alone decides storage. The server validates each request and runs it as the class's own statics would, and masks failures past validation as `Request failed.`; `expose` names the classes and properties served and `check` authorizes each request with a context you pass. Reads, inserts, writes by id, relations and instance writes travel; `count`, writes by filter, `Query`, transactions and live rows don't.

  SQL generation now refuses an unknown operator, sort order, or a limit or offset that isn't a whole number. A failed SQLite statement over 4KB is reported unformatted. Ordering by, or matching null on, a required relation no longer throws.

## 0.19.0

### Minor Changes

- [#66](https://github.com/gabeklein/expressive-orm/pull/66) [`2ddee0c`](https://github.com/gabeklein/expressive-orm/commit/2ddee0c5d766eb48e4d992cfdfc22fc34f3ec550) Only a connection without `sync` - a `Memory` - takes classes no connection binds. A class left unlisted on SQLite or Postgres rejects with `No database connection` again, instead of joining without a table.

### Patch Changes

- [#65](https://github.com/gabeklein/expressive-orm/pull/65) [`d8a845d`](https://github.com/gabeklein/expressive-orm/commit/d8a845d97914029de95998b4731d34c57720b440) `Type.count()` inside `transaction` no longer hangs on Bun.

- [#64](https://github.com/gabeklein/expressive-orm/pull/64) [`e38054e`](https://github.com/gabeklein/expressive-orm/commit/e38054e27400a618b31b5f0f7845f2be3cc54cac) Agent skills checked against the source: test setup on `Memory` and how classes join the last connection, persisted `Memory`, React Native, forcing a sync, the CLI entry, Postgres `sync(false)` and `static schema`, and corrections to `timezone`, `one(id)` and `static schema`. `Connection`'s JSDoc is attached to the class again.

## 0.18.0

### Minor Changes

- [#54](https://github.com/gabeklein/expressive-orm/pull/54) [`3ff4f2b`](https://github.com/gabeklein/expressive-orm/commit/3ff4f2b7cc5086e0740780398db410e88a8dcad0) Breaking: `Type.one(where?, expect?)` resolves the live entity, loaded as `load(where, 1)` - a loaded entity settles the fetched row and is returned as is. It takes a filter only; `get(id)` covers ids, and an id throws. `Type.find` is now `Type.query(where?, limit?, offset?)`, still resolving frozen rows through the driver's `select` alone; `query(callback)` stays the `Query` builder, and `query()` without arguments now reads rows rather than building a `Query`. `rows()` handles follow: `find` is `query`, and `one` resolves an entity.

  `date.created()` marks the class's recency. Without a filter - `{}` and all-`undefined` filters included - `query`, `load` and `one` take the newest first by it then by `id`, else by an incrementing `id`, else unordered - and `one()` without a filter then throws asking for one. A second `created()` on one class throws.

- [#56](https://github.com/gabeklein/expressive-orm/pull/56) [`d946b59`](https://github.com/gabeklein/expressive-orm/commit/d946b597a91d1f4219aee47301d6b9adea29c563) Breaking: `Type.all(pageSize, where?)` is gone - use `query(where, pageSize)`, arguments swapped. `query(where, limit, offset?)` with a numeric `limit` now returns `Type.Results` rather than a plain `Promise<Columns[]>`: it resolves its first `limit` rows when awaited and, iterated with `for await`, yields every match `limit` rows per select. A `limit` typed `number | undefined` resolves rows. A limit of `0` reads every match in one batch. `rows()` handles follow.

  A read with a limit is always totally ordered: the filter's `asc()` / `desc()`, else the class's newest first, then by id. Every limited select now carries an `ORDER BY` - `one`, `load(where, limit)` and the by-id load behind `get` included. `one({ ... })` now resolves the newest match rather than any.

## 0.17.0

### Minor Changes

- [#60](https://github.com/gabeklein/expressive-orm/pull/60) [`5e6ac69`](https://github.com/gabeklein/expressive-orm/commit/5e6ac69fd0980879590d6d0bf7dddd00fed76615) **A class without a connection joins the last one created.** On first use, a class no connection binds joins the connection created last while it is open, as if listed in its `new` - field codecs included, and covered by `sync` if the connection is not yet awaited. A test needs only `Memory.new()`. Closing it unbinds them; with none open, statements still reject with `No database connection`. Previously such a class rejected even with a connection open.

- [#59](https://github.com/gabeklein/expressive-orm/pull/59) [`9f0596d`](https://github.com/gabeklein/expressive-orm/commit/9f0596dfa3f9c3921f1f440aa49e88ffa37d48ec) **`Memory` is a connection class.** `Memory.new([User, Post])` binds classes like `SQLiteConnection.new`, so tests and prototypes swap one class name. `db.clear()` deletes every row, restarts ids and destroys loaded entities - between tests. Persistence moves to a second argument: `Memory.new(types, "data.json")` is a JSON file on Bun, Node or Deno and an IndexedDB database in a browser, or pass a `Memory.Adapter`. `memory({ persist })`, `memory.file` and `memory.indexedDB` are removed; `memory()` is deprecated.

## 0.16.0

### Minor Changes

- [#37](https://github.com/gabeklein/expressive-orm/pull/37) [`da081bd`](https://github.com/gabeklein/expressive-orm/commit/da081bd0ed401965f6ec097099034022adb6e215) **`memory({ persist })` survives a reload.** An adapter loads every table when the connection opens and saves the changed ones a macrotask after each write, id counters included; a failed save logs and retries, and `close()` waits for an open transaction and the last save. `memory.indexedDB(name)` persists in the browser, `memory.file(path)` to a JSON file on Bun, Node 20.16+ or 22.3+, or Deno, keeping `Date`s, through a temp file and rename. A transaction saves once it commits; a rollback saves nothing.

## 0.15.1

### Patch Changes

- [#49](https://github.com/gabeklein/expressive-orm/pull/49) [`8d351b8`](https://github.com/gabeklein/expressive-orm/commit/8d351b81030922a9135f779f94af6baae37d475f) **`@expressive/orm` bundles under Metro.** `transaction` takes `AsyncLocalStorage` from `process.getBuiltinModule` instead of a dynamic `import()`, which Metro's bundler rejects, so a React Native app importing `@expressive/orm` - `memory()` included - builds. `transaction` now needs Node 20.16+ or 22.3+, Bun, Deno, or Workers with `nodejs_compat`; elsewhere, React Native included, it throws.

## 0.15.0

### Minor Changes

- [#51](https://github.com/gabeklein/expressive-orm/pull/51) [`8905fb4`](https://github.com/gabeklein/expressive-orm/commit/8905fb4a3553437e2ac3d7c3e33e564c7a46cd55) Fields declare portable datatypes and connections own storage. A field checks plain values the same on every side - integer ranges, decimal precision and scale, string length - and a connection takes and returns them, Dates and JSON values included, storing them through codecs chosen by the field's base helper (`Connection.Codec`, a protected `codecs` getter). One schema module importing only `@expressive/orm` binds to SQLite, D1, Postgres, `memory()` or a connection forwarding to a server, and the SQL floor checks forwarded values again before storing them. `Connection.new` throws for a field the connection can't store.

  Breaking: orm declares the portable types - `str` text, varchar, char, uuid; `num` integer (now the default everywhere), smallint, bigint, real, double, decimal, numeric; `date` timestamp, date, time, with `timezone`; `bool` boolean. Storage-only types are dropped - `date` ms, seconds, integer and text, `num` float, `bool` with `either`, `one` integer and bigint (a relation takes its key's type), Postgres `serial` and `interval` - with their `sql.*` tokens. The column classes and `X.Type` hooks are gone (`StringColumn`, `NumericColumn`, `BooleanColumn`, `TimeColumn`, `ForeignColumn`); `@expressive/sql` exports `codecs` instead. `Field.datatype` is gone. `memory()` stores values as given.

  Every helper gains `.and(...presets)`, returning the same helper with those options first; `date.created` and `date.updated` are presets of `date`.

  A `date({ type: "date" })` column is a calendar day, not an instant: a Date gives its local day, a `"YYYY-MM-DD"` string is that day, and it reads as local midnight. It crosses every connection and is stored as `YYYY-MM-DD`, so a client and server in different time zones agree.

- [#50](https://github.com/gabeklein/expressive-orm/pull/50) [`f5cafff`](https://github.com/gabeklein/expressive-orm/commit/f5cafff8d048e390a48dd6c67315ccdc2496e464) `Type.load(where?, limit?, offset?)` resolves live entities for a filter in one select, reusing and settling loaded ones; `rows()` handles gain `load`. `connection.before(Type, { delete(row) })` gates a delete by id - a throw cancels it - and `connection.after(Type, { delete(row) })` runs best-effort effects once it is done: awaited, errors logged rather than thrown, after commit inside a transaction. Each returns a remover.

## 0.14.0

### Minor Changes

- [#34](https://github.com/gabeklein/expressive-orm/pull/34) [`7603ed0`](https://github.com/gabeklein/expressive-orm/commit/7603ed0b12d4305c34adc1cca5b0126dcdde01ee) **`evaluate(store, builder, params)` runs a query in JS over any row store.** The memory driver's evaluator is now exported from `@expressive/orm/driver`, so a driver without a query language implements `evaluate.Store` (`rows`, `insert`, `update`, `delete` per table) and gets joins, filters, ordering, computed values and writes from `prepare`. `rows` receives the conditions the query puts on that table alone, for a store that can filter. A query update now writes each row once, however many joined rows match it.

- [#47](https://github.com/gabeklein/expressive-orm/pull/47) [`9cf9cde`](https://github.com/gabeklein/expressive-orm/commit/9cf9cde5a0b5e74c8f514e44ee68a88d7cb63f03) Driver seams move to `@expressive/orm/driver`: `Builder`, `Where`, `Computed`, `DataField`, `DataTable`, `Parameter` and `QueryTemplate`. The root entry - and `@expressive/sql`'s, which re-exports it - keeps the app API. `Where` stays on the root as a type. A driver imports these, and `evaluate`, from `@expressive/orm/driver`.

- [#41](https://github.com/gabeklein/expressive-orm/pull/41) [`4f3e23c`](https://github.com/gabeklein/expressive-orm/commit/4f3e23c9e75cd4f9dc65e7ebda02577829e4d0d1) **`memory()` runs transactions, and every driver gets them from `@expressive/orm`.** `transaction(fn)`, the connection lock (`lock()`, `idle()`) and the journal that restores instances move from `@expressive/sql`'s `Connection` to `@expressive/orm`'s, over a protected `transact(fn)` hook, so a driver without SQL implements `transact` and nothing else. On `memory()` a rollback restores every table and the next id, subscribers hear of changes once a transaction commits, and statements from outside an open transaction wait for it. Like the SQL drivers, it needs `AsyncLocalStorage` and throws without it.

### Patch Changes

- [#46](https://github.com/gabeklein/expressive-orm/pull/46) [`acd61f1`](https://github.com/gabeklein/expressive-orm/commit/acd61f112e38d330fe7c990e974bf6595a59699a) Document the public API in JSDoc, so hovers and completions carry each symbol's contract, and correct the agent skills against the source: `json()` takes one option, relation writes insert an object without `id`, `where(Other)` needs a join condition on SQL, `num()` is a 32-bit integer on SQL, default ordering of `find()` and `one()`, and an error table.

- [#44](https://github.com/gabeklein/expressive-orm/pull/44) [`567a398`](https://github.com/gabeklein/expressive-orm/commit/567a3982aeea543aeadec8d9529b836187671330) Ship each package's agent skill in the package, at `skills/expressive-<pkg>/SKILL.md`, so the docs an agent reads match the installed version. Agents read them from `node_modules/@expressive/<pkg>/skills/` - point one there with a line in `AGENTS.md`, or `npx skills add gabeklein/expressive`.

- [#46](https://github.com/gabeklein/expressive-orm/pull/46) [`acd61f1`](https://github.com/gabeklein/expressive-orm/commit/acd61f112e38d330fe7c990e974bf6595a59699a) `Rows`, the type of a `rows()` field, is exported. `static subset` is documented: it scopes a class to part of a shared table.

## 0.13.0

### Minor Changes

- [#22](https://github.com/gabeklein/expressive-orm/pull/22) [`23f442c`](https://github.com/gabeklein/expressive-orm/commit/23f442c449927b10c9fb9b240eaa5161e6a01672) **Datatypes as modifiers.** `sql.*` names a column's datatype, with factories for sized ones: `num(sql.bigint, null)`, `str(sql.varchar(120), unique)`, `num(sql.decimal(10, 2))`. A datatype of another helper, like `num(sql.text)`, is a type error. `@expressive/postgres` adds `sql.serial`, `sql.timestamptz`, `sql.timetz` and `sql.interval`. `unique` and `index` join `optional` as modifiers; `null` replaces `orNull`, which is deprecated.

  **Indexes.** `index`, or `{ index: "name" }`, makes `sync` create a missing index, named `<table>_<column>` by default. On SQLite an existing single-column index on the column counts.

  **`key()` declares any id.** `key()` is an incrementing integer, typed `number`; `key(sql.text, { column: "name" })` a string required on insert; `key(sql.uuid)` a string generated on insert as a UUIDv7 when absent. A non-integer numeric key does not increment. `uuid()` is deprecated for `key(sql.uuid)` or `str(sql.uuid)`.

  **Epoch dates.** `date(sql.ms)` stores a `Date` as epoch milliseconds - INTEGER on SQLite, BIGINT on Postgres; `date(sql.seconds)` names the existing epoch-seconds `integer` storage.

  **`Query` is a `Promise`.** It has `catch` and `finally`, so returning one from an async function typechecks.

- [#16](https://github.com/gabeklein/expressive-orm/pull/16) [`d4ee4e4`](https://github.com/gabeklein/expressive-orm/commit/d4ee4e443867520f8422b4c9b5bb240157ae3449) Rebuilt on `@expressive/mvc`. Entities are Models, the driver contract is a small floor with optional capabilities, and `Query` lives here.

  **Entities are Models.** `Type` extends `Model` from `@expressive/mvc`, now a peer dependency (`^0.94.0`). Observe an entity with `get(effect)` or `set(callback)`; destroy it with `set(null)`. Field helpers (`str`, `num`, `bool`, `date`, `uuid`, `json`, `one`) are `def` instructions; the private `use`/`init` registry is gone.

  **Renamed**

  - Static `Type.get(where, limit, offset)` is `Type.find`.
  - Field `get(Child)` is `rows(Child, key?)`: a handle with `find`, `one` and `insert` applying the foreign key. It no longer mints a subclass of `Child`.
  - The driver floor's `get(table, constraints, limit, offset)` is `select` - `get` is Model's.
  - The constraint query behind `find`, `one` and `all` is the protected `fetch`.
  - A `Field`'s JS constructor moves from `type` to `kind`; `type` is the datatype string.
  - `Type.KeyOf` and `Type.Result` are removed.
  - `values` is `columns`: the row keyed by property, decoded, a relation as its id - never suspending or loading a relation - in the shape `insert` takes. `get()` is the full snapshot. The `Values` type is `Columns` (`Type.Columns<T>`).

  **Rows.** Static reads return plain data; an instance is a reference for working with one live row.

  - `find`, `one` (`one(id)` included), `all` and the `rows()` handle's `find` and `one` resolve rows in the `columns` shape: decoded, a relation as its id, frozen, JSON-safe. They neither read nor fill the identity map; `one(id, reload)` is gone. Take an instance with `Type.get(id)`.
  - A row passed as a relation value - to `insert`, a filter or a query insert - stands for its id.

  **Writes**

  - Entities are read-only: assigning a field throws `User.name is read-only; use set().` `save()`, instance `update(data)` and dirty tracking are gone.
  - `await entity.set(patch)` is the write: it prepares the patch, updates the row, then settles the stored values into the entity - observers notified once - and resolves to the keys that changed. A relation takes an entity, an id or a row; `null` clears a nullable column, here and in static `update`. It rejects on a deleted entity, or one still loading. `set`'s other forms are Model's.
  - `Type.new(values)` inserts a row. It returns the entity at once, its columns suspending until the row lands; awaiting resolves to it with its `id` and defaults, registered in the identity map. A failed insert destroys it and rejects awaits and pending reads; awaited, it stops there, otherwise mvc reports it to `catch` as `setup`.
  - Static `update(id, data)` writes by id, resolves `void` and settles the written values into a loaded entity, so it stays current without live rows.
  - `insert(data)` always inserts, so a supplied key is written, and resolves the stored row - `id` and database defaults included - not an entity. `rows()`'s `insert` likewise.
  - Static `delete(id)` removes a row by id, evicting and destroying a loaded entity.
  - `delete()` evicts the entity and destroys it. `set(patch)` and `delete()` on a deleted entity reject.
  - `all(pageSize, where?)` pages through `find`; `subset` scopes a class's reads and writes.

  **Relations**

  - `one(Other)` holds a reference: not adopted, not destroyed with its parent, and parents sharing a row read the same instance. It records `onDelete` and `onUpdate`.
  - `one(Other, lazy)` reads like an unset mvc property: the first read starts the load and throws mvc's suspense, resolving when the entity lands. Setting an id loads it the same way unless already loaded.

  **Columns**

  - `str`, `num`, `bool` and `date` build datatype-aware fields that validate on write: `str` checks type and `length`, `num` rejects non-numbers and `NaN`, `bool` rejects non-booleans and stores through `either` (default `1`/`0`), `date` rejects values that are not a date. `datatype` composes `type` with `length`, `precision`/`scale` and `collate`. `json` is `text`.
  - Each helper and `one` carries a `Types` interface for adapters to augment - `declare module '@expressive/orm' { namespace str { interface Types { varchar: VarChar } } }` - narrowing `type` and typing options per datatype. `str.Type`, `num.Type`, `bool.Type`, `date.Type` and `one.Type` hold the field class each helper constructs; an adapter replaces it with a subclass.
  - `optional`, `fallback`, `increment` and `primary` make a key optional in `Type.Insert` and a query insert; the property stays value-typed.
  - `id` is `num({ primary: true, increment: true })`, typed `string | number`. Redeclare it with any helper carrying `primary` to narrow it: `id = num({ column: "user_id", primary: true })` is a `number`, `id = uuid({ primary: true })` a `string`. `one(id)`, `update(id)`, the identity map and relation inputs follow it.

  **Connections**

  - `Connection` is an abstract class extending `Model`, exported from here. Construct one with `.new(types, ...)`, or bare `new` as a field of a Model that owns it. `using` binds each class's `Type.connection`; `close()` destroys the connection, its identity map and every entity loaded through it, and unbinds the classes. Awaiting a connection runs `sync` once, when it has one.
  - The floor is `select`, `insert`, `update(id)` and `remove(id)`, keyed by the class's primary column. Optional: `prepare(builder)` for `Query`, `subscribe(listener)` for live rows, `sync(fix?)` for schema.
  - The identity map is held per connection instead of module-global.

  **New**

  - Live rows. A driver's `subscribe(listener)` reports `{ table, op, id, row? }`. A loaded entity settles an `update`, reloading the row when `row` is absent; a `delete` destroys and evicts it; an `insert` changes nothing.
  - References. `Type.get(id)` returns the loaded entity or a placeholder registered in the identity map at once, loading the row. Its columns suspend until the row lands; awaiting it resolves to the entity. It and `Type.new` return `Type.Async<T>` - the entity, typed awaitable, so `await` is not flagged as redundant. A missing row rejects awaits and pending reads with `No {Type} found with id {id}` and evicts the placeholder. `get()` and `get(false)` stay Model's context lookup.
  - `memory()`, an in-memory connection: auto-increment ids, every constraint operator, `Query` executed over arrays (joins, nested and/or filters, order, limit, offset, projections, math and bitwise ops, parameters, data tables, inserts, updates and deletes across joins; raw templates throw), and every write reported through `subscribe`.
  - `Query` moves in from `@expressive/sql`. `Query(where => ...)` records tables, joins, filters, order, limit, selections, inserts, updates and deletes over entity classes; a connection's `prepare` renders or runs it. `where(Post).user.name` joins through `one()` - inner when required, left when nullable. A whole-entity selection resolves rows, as `find` does; `Query.Selects<Query.From<T>>` resolves `Type.Columns<T>[]`. A table inside a projection is the same row (`undefined` for a missing left join), and every result object is frozen. Without `prepare`, awaiting throws and `String(query)` lists the intent. `Type.query(fn?)` starts from the class.
  - Exports for drivers and generators: `Connection`, `Builder`, `Computed`, `DataField`, `DataTable`, `Parameter`, `QueryTemplate`. `Builder` carries `offset`.

  **Packaging.** ESM only, built with tsdown; modules no longer trip over circular imports when evaluated one by one. Most applications install `@expressive/sql`, which depends on and re-exports this package. The PGLite test harness is removed.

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

## 0.6.0

### Minor Changes

- Added one() instruction, field process is now asyncronous.

## 0.5.3

### Patch Changes

- build

## 0.5.2

### Patch Changes

- bugfix: preprocess where-fields before sending to query

## 0.5.1

### Patch Changes

- build

## 0.5.0

### Minor Changes

- refactored fields, snake_case table and column names

## 0.4.7

### Patch Changes

- bugfix: child types could not be renamed

## 0.4.6

### Patch Changes

- build

## 0.4.5

### Patch Changes

- init orm
