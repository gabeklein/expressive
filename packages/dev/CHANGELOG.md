# @expressive/dev

## 0.13.2

### Patch Changes

- [#1223](https://github.com/gabeklein/expressive/pull/1223) [`b9d98f3`](https://github.com/gabeklein/expressive/commit/b9d98f347d07b9c730e782db7cb614b1352f040a) In dev, the server runs the file an import now resolves to when one is added beside the file in use, or takes its place, such as `rule.ts` beside `rule/index.ts`. It kept running the old one until a restart, gates included.

- [#1218](https://github.com/gabeklein/expressive/pull/1218) [`c4a93c0`](https://github.com/gabeklein/expressive/commit/c4a93c0f7fb1bd68b017bdd34dbe58711252f79c) In dev, when a file the server imports becomes a folder, requests are answered by the folder's `index` without waiting for the file watcher. A failed attempt to run edited code again is made again by the next request.
- Updated dependencies [[`32d7cb8`](https://github.com/gabeklein/expressive/commit/32d7cb8b9800c9c4b9b04efac87560ef530ee1ca), [`74ca4b6`](https://github.com/gabeklein/expressive/commit/74ca4b6e266308baee089008223330d775058a3d), [`8a5d812`](https://github.com/gabeklein/expressive/commit/8a5d812892dad7eae1aba133ece144d7c3698d2d), [`080d5c0`](https://github.com/gabeklein/expressive/commit/080d5c0ded9a709bfa854f52f28b692548410dc1), [`9d93c49`](https://github.com/gabeklein/expressive/commit/9d93c4984af3d69f6d50c28cd4fc5a46c6dfe80c)]:
  - @expressive/mvc@0.102.2
  - @expressive/url@0.15.4

## 0.13.1

### Patch Changes

- [#1206](https://github.com/gabeklein/expressive/pull/1206) [`2dc0b2c`](https://github.com/gabeklein/expressive/commit/2dc0b2cb90a175430c71f8974b58eeb3f5e0112a) In dev, a request is judged by the gates on disk, and by `handle` in `index.ts` as saved, without waiting for the file watcher. Before it reported a save, a request could get past a stricter gate, a gate just added, or one whose imported rule had changed.
- Updated dependencies [[`ce36f83`](https://github.com/gabeklein/expressive/commit/ce36f83ddb9411b75505b49314f4389133c5d088)]:
  - @expressive/url@0.15.3

## 0.13.0

### Minor Changes

- [#1198](https://github.com/gabeklein/expressive/pull/1198) [`19d9092`](https://github.com/gabeklein/expressive/commit/19d90920e7e3084a53a4af8ab55be72dfd35662e) `expressive dev` offers to tell a project's coding agents where Expressive's guides are. Where no `AGENTS.md`, `CLAUDE.md` or installed `expressive` skill points to them, it asks at each start, until answered yes or no, whether to add a note to `AGENTS.md`. Without a terminal or an answer it changes nothing and prints the guide to read first. A no is remembered and stops both. In CI it does neither.

### Patch Changes

- [#1192](https://github.com/gabeklein/expressive/pull/1192) [`67f1959`](https://github.com/gabeklein/expressive/commit/67f1959387a3ad7fefe57c93a55d2759df1b2f9c) A layout keeps its route's params while a page below it shows: at `/projects/42/tasks`, the route `:id` around `tasks` has `match.id`, where `match` was `undefined` unless its path ended in `*`. `active` and `matches` now follow routes that mount further down, so a breadcrumb or title above them is right after moving into a section.

  `@expressive/dev` no longer adds these params to file routes itself.

- [#1186](https://github.com/gabeklein/expressive/pull/1186) [`9de1f52`](https://github.com/gabeklein/expressive/commit/9de1f52779b3a8e6bed5959e12bbbd8d4633f073) In dev, a call or entity a page imports no longer answers 404 to a request made just after an edit, while the page is read again - a script page or one in a plugin's own file type, such as `.mdx`.
- Updated dependencies [[`67f1959`](https://github.com/gabeklein/expressive/commit/67f1959387a3ad7fefe57c93a55d2759df1b2f9c), [`95e960b`](https://github.com/gabeklein/expressive/commit/95e960bba481040c41da957dad8550ab9fea8cfa)]:
  - @expressive/url@0.15.2

## 0.12.0

### Minor Changes

- [#1174](https://github.com/gabeklein/expressive/pull/1174) [`9d70f1c`](https://github.com/gabeklein/expressive/commit/9d70f1cf7219e839df11c6b9a01ddeb50e8d61b3) Give the client one copy of `@expressive/rpc` where an app installs its own beside the one the host needs, and warn when their versions differ. `configure()` in the app's copy had no effect on the calls, which went through the other. Server code importing a second copy is refused, naming both versions and where they are, as its errors and `Current` would not be the host's.

### Patch Changes

- [#1181](https://github.com/gabeklein/expressive/pull/1181) [`093ef3a`](https://github.com/gabeklein/expressive/commit/093ef3ab9df962e4d3152205d615a0e83438ea59) Fix three snags in a new app. `expressive dev` prepares the entity runtime up front, so the first page load no longer fails its first server call and reloads. An app without a `tsconfig.json` no longer prints `Failed to run dependency scan`. `expressive sql check` and `sync` also load imports without an extension, and ES modules in a package whose type is `commonjs`, on Node 22.15 or later.

- [#1180](https://github.com/gabeklein/expressive/pull/1180) [`04c922f`](https://github.com/gabeklein/expressive/commit/04c922f5417553dbce735ca59ea5d985212953ac) `NavLinks` lists the page of a folder's Route class by the class's `label` and `meta`. The home page showed as `/`, and a section's own page as its path in a `NavLinks` inside that section.
- Updated dependencies [[`bfe3e21`](https://github.com/gabeklein/expressive/commit/bfe3e21f392d83fc80ea65be789608fc7659f43c), [`0ee27e1`](https://github.com/gabeklein/expressive/commit/0ee27e1e0ab68e9f565181625bef8300c80313d2)]:
  - @expressive/mvc@0.102.1
  - @expressive/url@0.15.1

## 0.11.2

### Patch Changes

- [#1164](https://github.com/gabeklein/expressive/pull/1164) [`63ee7a4`](https://github.com/gabeklein/expressive/commit/63ee7a4793398a9d0abc4ce2f073b1051a4ab999) Run an index's re-exported default as its folder's gate. Under the `rpc()` plugin `export { default } from` left the folder open with no error, and importing a gate to export it was refused. A gate that loads as anything but a function or class now refuses its folder's calls, also in a built `/dev` app, where one loaded as `undefined` left `api/` open. An index whose `export *` leaves out a default from outside the folder fails.

- [#1167](https://github.com/gabeklein/expressive/pull/1167) [`0f1b0a0`](https://github.com/gabeklein/expressive/commit/0f1b0a0a5cad4fae5e5bf93d74f05c2dcd56f8e3) Keep dev safe while a file is being saved, as a save may empty or move a file before writing it. A Model in an emptied file no longer starts over, and routes importing it no longer fail: dev waits for its text, and after 100ms fails with an error naming it - write `export {}` to leave a file with no code. Calls no longer pass a gate being saved - an `api/` index or a `_` module. An empty one refuses its calls, and fails a build; delete the file for no gate.
- Updated dependencies [[`6d80504`](https://github.com/gabeklein/expressive/commit/6d80504bef3c8be56ce23de6c06e7d6df66ff5e4), [`a1ed5bd`](https://github.com/gabeklein/expressive/commit/a1ed5bda1cf3bb1b93e02815e32bb4c358ddc8bc), [`63ee7a4`](https://github.com/gabeklein/expressive/commit/63ee7a4793398a9d0abc4ce2f073b1051a4ab999), [`58bedbe`](https://github.com/gabeklein/expressive/commit/58bedbe14a5ff998ba35bdb46ac18427467441a3), [`0f1b0a0`](https://github.com/gabeklein/expressive/commit/0f1b0a0a5cad4fae5e5bf93d74f05c2dcd56f8e3)]:
  - @expressive/rpc@0.8.2
  - @expressive/jsx@0.3.2

## 0.11.1

### Patch Changes

- [#1156](https://github.com/gabeklein/expressive/pull/1156) [`c34052c`](https://github.com/gabeklein/expressive/commit/c34052c11d35fe71209baa97f447dc56d858c90a) A statement refused after its session ended no longer ends the server when nobody awaits it. The built Node server, a `server.ts` using its listener, and `expressive dev` log it instead, naming its class and kind on a SQL driver. Awaiting it still rejects, and any other unhandled rejection is left to the runtime, which by default ends the process.

- [#1150](https://github.com/gabeklein/expressive/pull/1150) [`c73ac7b`](https://github.com/gabeklein/expressive/commit/c73ac7b9f9eeeda23dfb34539c8c000e42fdd6a1) In dev, a server file added after another already imports it - or deleted and made again, as an `index.ts` its folder is imported by - is found at once. Calls and routes importing it kept failing with "Failed to load url" until that other file was edited.

  Editing an entity shared with pages no longer logs "already has assigned connection" for the others its connection binds.

- [#1155](https://github.com/gabeklein/expressive/pull/1155) [`07ceb7d`](https://github.com/gabeklein/expressive/commit/07ceb7d3d241f70563a495d4a7b1000e7a25d938) `db.transaction(() => next())` in `handle` or a gate rolls back when a gate, route or call below throws. Its writes were committed before, as the throw reached the transaction as an error reply. The client gets the same reply as before. A query in the transaction after that throws. A thrown `Redirect` still commits, and so does a returned `Response`, whatever its status.
- Updated dependencies [[`200a522`](https://github.com/gabeklein/expressive/commit/200a522a7b666a1a3ce89559cea10e759a351656), [`07ceb7d`](https://github.com/gabeklein/expressive/commit/07ceb7d3d241f70563a495d4a7b1000e7a25d938)]:
  - @expressive/cli@0.5.2
  - @expressive/rpc@0.8.1

## 0.11.0

### Minor Changes

- [#1138](https://github.com/gabeklein/expressive/pull/1138) [`bef6b9b`](https://github.com/gabeklein/expressive/commit/bef6b9b79864ecce9599ca926c51e1ee167c774a) A server build keeps class names, whichever minifier it uses, so an entity's table no longer changes with the bundle. The bundler renamed a class whose name was taken, by another class or by a global any file uses: one `new Event("x")` moved `class Event` from table `event` to a new, empty `event$1`.

  **Before upgrading a deployed app**, look in its database for tables with a `$` in the name, or short random names if you minify the server. The new build goes back to the plain name, so rows in those tables must be moved:

  - Stop writes, and back the database up.
  - If there is no plain table, or it is empty and nothing refers to it, drop it and rename the other: `ALTER TABLE "event$1" RENAME TO "event"`. Foreign keys to the renamed table follow it.
  - If both hold rows, keep the one that other tables' foreign keys refer to, and copy the other's rows into it by column. An id found in both is two different rows: give one a new id, and change what refers to it. Then drop the emptied table, and rename the kept one if it isn't the plain one. On Postgres, set an incrementing id's sequence past the highest id.

  Vite's own minifier is now used for the server when `build.minify` is `"esbuild"` or `"terser"`, as those rename classes. The client keeps your choice.

- [#1074](https://github.com/gabeklein/expressive/pull/1074) [`7592cb2`](https://github.com/gabeklein/expressive/commit/7592cb268f2e973863b83628c837dc546cfb9f76) An `index.ts` in `api/` needs a gate, its `default`. Without pages, one that has none fails the build, and dev refuses its folder's requests. With pages it may hold calls, classes and types for them instead, and nothing else. A gate exported under another name, `gate` or `defualt`, guarded nothing and said nothing.

  Move helpers in an `index.ts` to another file, or give the folder a gate.

- [#1080](https://github.com/gabeklein/expressive/pull/1080) [`589d532`](https://github.com/gabeklein/expressive/commit/589d53264d9bf6515d1cec9876dc3236d2a5fde2) Dev passes `OPTIONS` to the app, as the build does. Vite answered it first, so a route's `OPTIONS`, a gate or `handle` never saw a preflight, and pages on other localhost ports could read replies the built server would keep from them.

  A page on another local port that calls the dev server needs CORS headers from the app, or `server.cors` in your Vite config.

- [#1125](https://github.com/gabeklein/expressive/pull/1125) [`97faf25`](https://github.com/gabeklein/expressive/commit/97faf25b760b86b02a3c16cc0d5910dc3ab64714) Security: a gate which returns anything but nothing, a `Response` or a fetch handler refuses the request, with a logged 500 naming its module or the path it guards. `return false` let it in, silently.

  Throw to refuse. Return nothing to pass: `() => void Session.new()`, or `() => { Session.new(); }`, not `() => Session.new()`. `route()` in `@expressive/rpc/http` reports others as a type error.

- [#1131](https://github.com/gabeklein/expressive/pull/1131) [`ec1e5bb`](https://github.com/gabeklein/expressive/commit/ec1e5bb24919ad1aa0124d51bdacd8e9f9de6d75) `handle` gets `settle(reply)`: it sends the reply at once, and resolves when its body has ended and all work handed over has settled. A session on its own client then stays open for it, `db.session(() => settle(next()), client)`, and the client can be released after.

- [#1139](https://github.com/gabeklein/expressive/pull/1139) [`36b08dc`](https://github.com/gabeklein/expressive/commit/36b08dcaf23cc9fbae665474dffcd51056d70d68) A stream that leaves a database session given a client no longer queries on the connection's own handle, past that client and any row security set on it.

  - A `Response` a gate, route or fetch handler builds has its body read in the session open around it, as a returned stream already was. A query in it runs on the session's client, or throws once the session has ended, which breaks off the reply.
  - `db.session(fn, client)` reads a `ReadableStream`, async generator or streaming `Response` that `fn` resolves to in that session, so a query in it throws. **Breaking:** one that queried after `fn` returned it must query first, or keep `fn` open until it ends - `settle(next())` in an app's `handle` does.

  Not caught: a stream that leaves through an outer variable, inside another object, or from `db.transaction` outside such a session - and a handler of Bun's `HTMLRewriter`, which Bun runs in no session.

  Such a `Response` is a new one, sent in chunks, without the `Content-Length` a runtime adds for a body it knows; one you set is kept, except on Workers. Replies outside a session given a client, `fetch`ed ones returned as they are, and files from `assets` are untouched.

  In a session given a client, and under `settle` there, bytes are read in larger chunks where the runtime allows, up to 256 KB on Node and Workers. Workers gave 4 KB, which made large replies slow.

  A gate that answers with a stream in place of one from below also releases its request's scope now.

- [#1115](https://github.com/gabeklein/expressive/pull/1115) [`13d01d5`](https://github.com/gabeklein/expressive/commit/13d01d53d33b5498948195f867a0e8fd3bc4beb4) Hot reload for server code keeps state. An edit runs that file and the files importing it, no others, and Models they made with `X.new()` stay live with the edited methods. A Model whose fields changed starts over, with those holding it. An edit to a table swaps it together with its connection, keeping its rows. The terminal says what started over, and takes Vite's shortcuts - `r` and enter starts everything over.

- [#1079](https://github.com/gabeklein/expressive/pull/1079) [`a82d3ef`](https://github.com/gabeklein/expressive/commit/a82d3ef9c725019ebb49962143569c75d8cf09f5) The built Node server listens on the variable `PORT`, as most hosts set it, over `port` from `index.ts`. On `SIGTERM` or `SIGINT` it takes no more requests, gives those it has up to five seconds, and exits. It died at once, and in a container, as process 1, ignored both. A root `server.ts` still does as it likes.

- [#1067](https://github.com/gabeklein/expressive/pull/1067) [`9dbaafb`](https://github.com/gabeklein/expressive/commit/9dbaafbfe62101252c0c1c93551392c997471ee2) Route params are plain values both ways. `route.match` gives each `:name` decoded, and `route.go({ name })` encodes it - `go({ id: "a/b" })` left the route, and `"a?b"` lost all after the `?`.

  Remove `decodeURIComponent` around a `match` value and `encodeURIComponent` around one given to `go`, or it runs twice. `match["*"]` stays as written in the URL, and so does a path string given to `go` or a link. `go` throws for an empty, `.` or `..` param, which a URL drops.

### Patch Changes

- [#1112](https://github.com/gabeklein/expressive/pull/1112) [`12f1495`](https://github.com/gabeklein/expressive/commit/12f14958ebc0581518c6bce00c550976e53e9e96) `expressive dev build` exits when a page's module starts a timer as it loads, or a failed build leaves something running. It printed "Prerendered" and hung, stalling a CI deploy. What still runs gets five seconds to finish, then a line on stderr says it was cut off; a build that leaves nothing running exits at once, as before. A build that Vite's `build.watch` keeps going is left alone, and `runBuild` never ends its caller's process.

- [#1126](https://github.com/gabeklein/expressive/pull/1126) [`865511f`](https://github.com/gabeklein/expressive/commit/865511ff006e7a43523e426d581fa6f3f937ee8b) A file saved again within 50 ms, as by a formatter on save, is no longer missed by the dev server.

- [#1114](https://github.com/gabeklein/expressive/pull/1114) [`aaaef6a`](https://github.com/gabeklein/expressive/commit/aaaef6a9e1add59371e94e4d60999cbbaceeba28) A second copy of `@expressive/dev` loads after the first has shown a page. It threw `Cannot read properties of undefined (reading 'hasOwnProperty')` on import.

- [#1054](https://github.com/gabeklein/expressive/pull/1054) [`df6ec0c`](https://github.com/gabeklein/expressive/commit/df6ec0c9a58e488dc26885bc3c9320403d5e28b0) A settings error links to the section of the docs that covers what to use instead.

- [#1072](https://github.com/gabeklein/expressive/pull/1072) [`e0689de`](https://github.com/gabeklein/expressive/commit/e0689dedb67a509340339039a3560ec741a989e8) Security: dev refuses the requests of an `api/` folder whose `index.ts` exports a verb, or `Params`, and no `default`, as the build does. It served them ungated.

- [#1066](https://github.com/gabeklein/expressive/pull/1066) [`8ff573c`](https://github.com/gabeklein/expressive/commit/8ff573c0d029292b3be760bdba0312f02874dd0b) A class exported to the client is recognized when its base comes through a path alias, a re-export or `export *` in your own modules and linked workspace packages. Such a class exported from a server module is served now, by its own rules and its folder's gates. Before, a base behind an alias was taken for an Error, so an entity extending it built and typechecked but had no `where` or `one` on the page, and one behind a re-export was refused. A base behind an alias that is not a class, or not an Error or remote class, now fails the build as one behind a relative path does.

  In dev, editing the file that declares a base scans the server module again.

- [#1078](https://github.com/gabeklein/expressive/pull/1078) [`4fea0d0`](https://github.com/gabeklein/expressive/commit/4fea0d0d9d185d624205046221ad7f047978240a) A build runs in a project whose `package.json` says `"type": "commonjs"`, as `npm init -y` now writes. Pages failed to prerender with `Unexpected token 'export'`, and `node dist/server/index.js` with `Unexpected token 'import'`. The server build now writes its own `dist/server/package.json`.

- [#1127](https://github.com/gabeklein/expressive/pull/1127) [`30d548a`](https://github.com/gabeklein/expressive/commit/30d548a7bb8a60d8c2e5829e3245edd64d0051ab) A page stays as it is while a server file it imports is edited, unless the calls it takes from there change. Every save of one reloaded the page or ran it again.
- Updated dependencies [[`6665fc1`](https://github.com/gabeklein/expressive/commit/6665fc1dec72399307bb525b2c41c1b666ff4ce6), [`12f1495`](https://github.com/gabeklein/expressive/commit/12f14958ebc0581518c6bce00c550976e53e9e96), [`bef6b9b`](https://github.com/gabeklein/expressive/commit/bef6b9b79864ecce9599ca926c51e1ee167c774a), [`ec1e5bb`](https://github.com/gabeklein/expressive/commit/ec1e5bb24919ad1aa0124d51bdacd8e9f9de6d75), [`f8b9eb3`](https://github.com/gabeklein/expressive/commit/f8b9eb32226a0856019abe36bf3c94d786dada11), [`686f76b`](https://github.com/gabeklein/expressive/commit/686f76b938142911c339c18552655812bde4c1de), [`e6fbf95`](https://github.com/gabeklein/expressive/commit/e6fbf95366b88280e6a0fb8e3ec5805f54c3ee5e), [`cae7507`](https://github.com/gabeklein/expressive/commit/cae7507e5410c660a7ec0ba62dd6ce59931055d1), [`63d315a`](https://github.com/gabeklein/expressive/commit/63d315ab70fe86b34717971b260a8c8ff8aa7277), [`ec1e5bb`](https://github.com/gabeklein/expressive/commit/ec1e5bb24919ad1aa0124d51bdacd8e9f9de6d75), [`9c91422`](https://github.com/gabeklein/expressive/commit/9c91422f22a8e49555395b939f60e7749d7bb12e), [`aaef3bf`](https://github.com/gabeklein/expressive/commit/aaef3bf2c181af5bae71f63f8f61395c0b1a5bab), [`6093d73`](https://github.com/gabeklein/expressive/commit/6093d733cd9922a47da9358a5687b5af906d6df6), [`837b025`](https://github.com/gabeklein/expressive/commit/837b025ca9ce97867666f9f40ccf87a994a95588), [`97faf25`](https://github.com/gabeklein/expressive/commit/97faf25b760b86b02a3c16cc0d5910dc3ab64714), [`a5ece0e`](https://github.com/gabeklein/expressive/commit/a5ece0e1c062fc30384043c2337b301e860e6a1c), [`f443126`](https://github.com/gabeklein/expressive/commit/f443126571924f204fe1d67d8097108ca16317a7), [`874d597`](https://github.com/gabeklein/expressive/commit/874d597ee4c079b74fd9331d42dd81b07c344bc3), [`865511f`](https://github.com/gabeklein/expressive/commit/865511ff006e7a43523e426d581fa6f3f937ee8b), [`1969ceb`](https://github.com/gabeklein/expressive/commit/1969ceb44f75b6aaf6e151b9e4f76ee057b60161), [`e0987c2`](https://github.com/gabeklein/expressive/commit/e0987c2c06fc282fc7eab3d3d6746c9311db518e), [`82bb2e3`](https://github.com/gabeklein/expressive/commit/82bb2e3933fa51407e306914f3e3f4263dc489d6), [`d233890`](https://github.com/gabeklein/expressive/commit/d233890b65892e8bb1a3d9e631a7e7155a076e87), [`de90b83`](https://github.com/gabeklein/expressive/commit/de90b830f87f5baa5b13901ef7c343b2bf85655c), [`4dcb3e7`](https://github.com/gabeklein/expressive/commit/4dcb3e7a2d894e1f745618efa4e4a21d74518bc4), [`2b9df30`](https://github.com/gabeklein/expressive/commit/2b9df3032e3072bdea952697589d5919079ab9d4), [`755e2cf`](https://github.com/gabeklein/expressive/commit/755e2cf04bee57faa6b2537278b4bf2c603080cf), [`67784e9`](https://github.com/gabeklein/expressive/commit/67784e917ec995aa9b298cfeec855e191cf998bb), [`36b08dc`](https://github.com/gabeklein/expressive/commit/36b08dcaf23cc9fbae665474dffcd51056d70d68), [`e1c36c8`](https://github.com/gabeklein/expressive/commit/e1c36c852552dba5e43c654ce59ec823b44e1140), [`8ff573c`](https://github.com/gabeklein/expressive/commit/8ff573c0d029292b3be760bdba0312f02874dd0b), [`0e73d23`](https://github.com/gabeklein/expressive/commit/0e73d230d5cc6d4ace3b9c4dd0501e8a97a04ef5), [`7d705ef`](https://github.com/gabeklein/expressive/commit/7d705efbce8265c85a041faa71111c2dd39fb914), [`58e40fc`](https://github.com/gabeklein/expressive/commit/58e40fcf5f1433fa83b976ab44b51bbf76d283f2), [`efb0475`](https://github.com/gabeklein/expressive/commit/efb047574cfdb32d51c37f6ddbd6547937e27f33), [`9dbaafb`](https://github.com/gabeklein/expressive/commit/9dbaafbfe62101252c0c1c93551392c997471ee2), [`a74392e`](https://github.com/gabeklein/expressive/commit/a74392e213ac7e3bde184ad5f7d86bc0130b6aed)]:
  - @expressive/mvc@0.102.0
  - @expressive/cli@0.5.1
  - @expressive/rpc@0.8.0
  - @expressive/jsx@0.3.1
  - @expressive/env@0.4.0
  - @expressive/inspect@0.7.0
  - @expressive/url@0.15.0

## 0.10.0

### Minor Changes

- [#983](https://github.com/gabeklein/expressive/pull/983) [`3ad62b4`](https://github.com/gabeklein/expressive/commit/3ad62b455634c015f7c9665979b3b2167e34cbe9) Every module in `api/` but a `(name).ts` route follows one export rule. An `index.ts` may export calls beside its gate, and needs no gate. A module may re-export calls and `Error` classes of other `api/` modules, so an `api/index.ts` can collect them for the app - each is served where it is declared, under that module's gates. As before, only what the client imports is served.

  An index exporting a call that a module on its path also exports, such as `api/orders/index.ts` and `api/orders.ts`, now fails when the client imports it. An index with no gate fails only if it exports nothing or misspells `default`, and dev refuses its folder's requests until it is fixed.

- [#982](https://github.com/gabeklein/expressive/pull/982) [`e8ad42d`](https://github.com/gabeklein/expressive/commit/e8ad42da176d213369098efd2b93fd0ab6538157) `expressive dev` and `expressive dev build` take a project with only an `api/` folder - no `app/` or `app.tsx`. It serves its HTTP routes, gates, `handle` and `public/` files, and builds no client code. Calls still need a client that imports them.

- [#991](https://github.com/gabeklein/expressive/pull/991) [`6bef014`](https://github.com/gabeklein/expressive/commit/6bef014efaac804177540aa37ea7e30a8f8bd07a) `Route` from `@expressive/dev` is now `@expressive/url`'s own class, extended for the routes files export. Drop `protected` from `Frame`, `Index`, `Default`, `Fallback` and `Catch` - TypeScript rejects it on them now:

  ```diff
  - protected Index() {
  + Index() {
  ```

  - A route module may extend `Route` from either package. One extending a second installed copy's fails generation, naming the file.
  - An overridden `render()` calling `super.render()` gets the matched route below, without the hooks.
  - An override of `go()` receives the finished path where it was called with an object.
  - `super.Default()` is gone: throw `NotFound` to defer to the route above.
  - A Route rendered in code behaves as in `@expressive/url`. Without a `fallback` it shows nothing while it suspends, where it left that to the route above - `fallback={false}` restores that. A relative `Redirect` from `@expressive/dev` thrown below it resolves against the file route it is in.
  - In development, a Route rendered in code that declares a hook or `pages` warns once per class: only the Route a file exports shows them.

- [#989](https://github.com/gabeklein/expressive/pull/989) [`2bf4d49`](https://github.com/gabeklein/expressive/commit/2bf4d49ab48ff36aac9bdb74b770cf27d721f016) A package can now show an app's pages its own way. `@expressive/dev/command` exports `Platform`, a Model holding the package's options, its Vite plugins, what it sends for a page and what it does with a finished build, and `Dev`, the `expressive dev` command, which takes it by `Dev.for()`. `expressive()` takes a `Platform` class in a hand-written Vite config. All are unstable, for packages rather than apps. `expressive()` now returns an array of plugins: use it in `plugins` as before, and read the host's `api` from its first entry.

  `expressive()` in a project's own Vite config now gives way to the host `expressive dev` adds, where both ran before.

  Requires Vite 8.3, up from 8.0. After `expressive dev` restarts on a Vite config change, it no longer loads that config again for every edit to a route.

- [#970](https://github.com/gabeklein/expressive/pull/970) [`7180c0e`](https://github.com/gabeklein/expressive/commit/7180c0e4247091697edca86e409d96d72393173c) Serve classes from a package in `api/` and `_` modules. A plain `api/` module, an `index.ts` or a `_` module may export a class extending one a package's `rpc-runtime` exports (`@expressive/rpc`'s classes from a package): the page imports it and gets the package's client class, in dev, the build and prerendering, on the node and fetch targets. Each use is one call at the module's path under the class's name in kebab case, behind the folder's gates, and only a class client code imports by name is served.

  One another `api/` module re-exports is served where it is declared, under that folder's gates. A remote class in a route stays on the server, as its other exports do. One imported from below an `api/` `[name]` folder fails dev and the build.

- [#939](https://github.com/gabeklein/expressive/pull/939) [`77c4814`](https://github.com/gabeklein/expressive/commit/77c481450ac1ee9f7964552b8dea2f61d1eeb7d4) Routing comes from `@expressive/url`, which replaces `@expressive/router`. An app on this version must not keep importing `@expressive/router`: the two copies do not share context, so a `Link` or `Route` from the old one does not see dev's router.

- [#1011](https://github.com/gabeklein/expressive/pull/1011) [`8c2cc7c`](https://github.com/gabeklein/expressive/commit/8c2cc7c2ce8d4a903367954a387b6fdfc9b816b1) The root route's `Frame` can return the whole document - `<html>`, `<head>` and `<body>` around `{children}` - in place of an `index.html`.

  - Every page opens in it, prerendered or not. In the browser its attributes and head tags stay live, as `<html lang={this.locale}>`.
  - `<script src="./theme.ts">` in its head is bundled on its own and runs before the first paint, or after parsing with `type="module"`.
  - `@expressive/dom`: `<html>`, `<head>` and `<body>` rendered below a container now stand for the document's own, where they made stray elements. `renderToString` takes `shell`, returning what they say.
  - `@expressive/dev`: `Platform.page` is handed `document`, and `Built` has one, rendering what surrounds every page through the platform's `/render`.

- [#1031](https://github.com/gabeklein/expressive/pull/1031) [`0c9130a`](https://github.com/gabeklein/expressive/commit/0c9130a3ff0fca308915548ff8f7b33ecf1d2620) A Route's `Layout` hook is now `Frame`: it wraps what the route shows, up to the whole document at the root. Rename the method, and its `_Layout` styles to `_Frame`:

  ```diff
  - Layout({ children }) {
  + Frame({ children }) {
  ```

  - `Prose` and `Docs` from `@expressive/mdx` renamed theirs too.
  - A Route file still declaring `Layout` fails generation, naming the file.
  - A component of your own named `Frame` on an `Mdx` route is now its frame - rename it.

- [#1002](https://github.com/gabeklein/expressive/pull/1002) [`412c56c`](https://github.com/gabeklein/expressive/commit/412c56c61821a33380cf324c214e9f3edc07de2e) `@expressive/web` is now the one package a web app installs: pages, `api/`, calls, the JSX runtime, the Vite plugins and `expressive dev`. `@expressive/dev` keeps the server, the build and the scan of `app/`, and serves an `api/` alone.

  An app with pages moves by its imports. Replace `@expressive/dev` with `@expressive/web` in `package.json`, `jsxImportSource`, `declare module` and every file - each entry keeps its name:

  ```diff
  - import { Link, Route } from "@expressive/dev";
  + import { Link, Route } from "@expressive/web";
  ```

  - `expressive dev` and `expressive dev build` work as before. With pages and only `@expressive/dev` installed they stop, naming `@expressive/web`.
  - `@expressive/dev` no longer exports `Link`, `NavLinks`, the styling and rendering names, `/jsx-runtime` or `/jsx-dev-runtime`, and no longer depends on `@expressive/dom`.
  - `expressive()` from `/vite` includes hot reload. Remove `hot()` from `@expressive/dom/vite` beside it: with both, the page fails to load.
  - `runBuild` from `@expressive/dev/vite` takes a platform in place of `html`, which moved to `@expressive/web/vite`'s.
  - `@expressive/mdx` runs on `@expressive/web`, still picked up where it is installed.

### Patch Changes

- [#977](https://github.com/gabeklein/expressive/pull/977) [`4a85fdc`](https://github.com/gabeklein/expressive/commit/4a85fdcd62a85659812b9d49cfe09e118dc5ddcf) In dev, a file or folder in `api/` named with `"`, `:`, `*`, `#`, `?`, `%` or `\` fails generation, as a route name already did.

  In dev, a route module may build a `Query` on a server module's class at module scope, and one reading that class's statics as it loads fails naming the static.

- [#1042](https://github.com/gabeklein/expressive/pull/1042) [`9fc9ac1`](https://github.com/gabeklein/expressive/commit/9fc9ac1d6eb1efcb00fa7c9d25b0f9325aba8b33) `expressive dev` stays on the port `index.ts` sets when Vite restarts, as it does after an edit to `vite.config.ts`, instead of moving to Vite's own.

- [#1005](https://github.com/gabeklein/expressive/pull/1005) [`5af03f0`](https://github.com/gabeklein/expressive/commit/5af03f06dc8a32c8d71c37ff22b0983ba3c9a835) `expressive dev` under pnpm no longer prints "Failed to resolve dependency" for the `/dom` and `/jsx` runtimes. Its help no longer assumes the project has pages.

- [#1036](https://github.com/gabeklein/expressive/pull/1036) [`3c95710`](https://github.com/gabeklein/expressive/commit/3c95710592a0b56023ed820b2cb65ebd5e601c71) Adding, removing or renaming a Route's `Frame`, `Index` or `Default` in development applies in place, or reloads where the open path depends on the `Default`. Removing one broke the page until a reload.

- [#992](https://github.com/gabeklein/expressive/pull/992) [`136ee8e`](https://github.com/gabeklein/expressive/commit/136ee8e248d4e541d2d6da865f140482833e698e) An unexpected error a call or its gate throws is logged with `console.error` on the server, in dev and in a build. It was lost behind a build's generic 500. Errors the client receives by class - an `HttpError`, an exported `Error` class - are not logged, so `@expressive/dev` no longer logs an exported class `handle` throws on a call.

  An error whose fields can't be sent, such as one that refers to itself, is logged with the reason and answers a 500. Thrown by a gate or `handle`, it made the request itself fail.

- [#1025](https://github.com/gabeklein/expressive/pull/1025) [`32efb9e`](https://github.com/gabeklein/expressive/commit/32efb9ef43447a3071df279aa8089384b1f90d4e) A page a `Frame` places with `<Route to="name" />` is no longer rebuilt, losing what was typed in it, when a conditional element ahead of it appears or goes.

- [#1043](https://github.com/gabeklein/expressive/pull/1043) [`b2b15d8`](https://github.com/gabeklein/expressive/commit/b2b15d82bb1a523153477545f5b5668d1bdfbd64) In dev, `api/` keeps working after its database tables are edited. A changed field or method on one could fail every query across a relation until the server restarted, any edit could fail with `already has assigned connection` where tables and connection sit in separate files, and `on` hooks could run twice.

  For now, an edit to server code reloads all of the app's server modules, in-memory state included, where one to a module exporting only classes used to patch them in place. Classes in the browser still are.

- [#1015](https://github.com/gabeklein/expressive/pull/1015) [`598740c`](https://github.com/gabeklein/expressive/commit/598740c676cf486498ece678ea1f0dd52237401b) An app compiles JSX source from another package, such as a monorepo's shared components, where that package doesn't install `@expressive/web` or `@expressive/mvc`. Under pnpm's and Bun's isolated installs it failed to resolve `@expressive/web/jsx-runtime`. Every package the app bundles now shares the app's own copy of each, one with another version installed too.
- Updated dependencies [[`7f59cc6`](https://github.com/gabeklein/expressive/commit/7f59cc6a262b57676a7e887cf6ed774048d016a7), [`489a6a6`](https://github.com/gabeklein/expressive/commit/489a6a6dd87c55c24d82f4c63a78f4bc9d885168), [`ec2e561`](https://github.com/gabeklein/expressive/commit/ec2e561b4e266935ccefa10febd640b6a003e659), [`bfc0371`](https://github.com/gabeklein/expressive/commit/bfc0371030b1e64e6685177b8ea654e1b8a6c39d), [`2b657c3`](https://github.com/gabeklein/expressive/commit/2b657c370a4f341be9cdcb4049cb733a805f27fa), [`c5a94ec`](https://github.com/gabeklein/expressive/commit/c5a94ec51ea6e88df0402db591a3d18a9f60fa22), [`8c2cc7c`](https://github.com/gabeklein/expressive/commit/8c2cc7c2ce8d4a903367954a387b6fdfc9b816b1), [`3d9590d`](https://github.com/gabeklein/expressive/commit/3d9590d35a7bcbc4bec27fe4fb036b463fe2f2cb), [`db7407c`](https://github.com/gabeklein/expressive/commit/db7407cf30db10c66267915e47e3b3fd351dbba7), [`301796f`](https://github.com/gabeklein/expressive/commit/301796f2251270ddacd4b893ca6d053ededf3acd), [`b3a70bd`](https://github.com/gabeklein/expressive/commit/b3a70bd6b3247190bea5fffc7807c6370fefc8a2), [`136ee8e`](https://github.com/gabeklein/expressive/commit/136ee8e248d4e541d2d6da865f140482833e698e), [`e65dee8`](https://github.com/gabeklein/expressive/commit/e65dee88b09694731d2a90cb3e0944005894b52d), [`1f9b92f`](https://github.com/gabeklein/expressive/commit/1f9b92f02e8b30950f1de7af4038aaab7824c890), [`83fcacf`](https://github.com/gabeklein/expressive/commit/83fcacf337f5effa872785d4a1425f8203d6ab84), [`84a2c51`](https://github.com/gabeklein/expressive/commit/84a2c51daf8b88375dfbcd7e7de528830d0efac2), [`77c4814`](https://github.com/gabeklein/expressive/commit/77c481450ac1ee9f7964552b8dea2f61d1eeb7d4), [`c5898c1`](https://github.com/gabeklein/expressive/commit/c5898c12064a84c76d7eb4507147108de3b61c88), [`3d51b20`](https://github.com/gabeklein/expressive/commit/3d51b20e15076bb57c36a61e5a4bfec0adb958da), [`943506b`](https://github.com/gabeklein/expressive/commit/943506b0b61fe64b89c158a68e0bfc417c4c6838), [`1f7477a`](https://github.com/gabeklein/expressive/commit/1f7477a085f2f2db694b7bb7779ca2a9aeacc068), [`77c4814`](https://github.com/gabeklein/expressive/commit/77c481450ac1ee9f7964552b8dea2f61d1eeb7d4)]:
  - @expressive/jsx@0.3.0
  - @expressive/cli@0.5.0
  - @expressive/env@0.3.0
  - @expressive/rpc@0.7.0
  - @expressive/mvc@0.101.0
  - @expressive/url@0.14.0
  - @expressive/inspect@0.6.11

## 0.9.0

### Minor Changes

- [#915](https://github.com/gabeklein/expressive/pull/915) [`00a5832`](https://github.com/gabeklein/expressive/commit/00a583234bd9fd8810eb7748e3294827697f318d) With no Vite config, an installed `@expressive/mdx` is added automatically, so `.mdx` files in a route folder are pages. An `.mdx` file there with no plugin for it fails generation, naming the fix.

- [#947](https://github.com/gabeklein/expressive/pull/947) [`7e6273c`](https://github.com/gabeklein/expressive/commit/7e6273cd7ea3d5b0c5a7f67aac351ae5aeed89e9) A Vite plugin can make a file type it compiles into pages, by declaring `api.expressiveRoutes` (`extensions`, `describe` - `RouteType` from `@expressive/dev/vite`). In a route folder each such file is a page by its plain name, with its `default` export as the page; a `_name` is a partial to import. `describe` can give each route a `label` and `meta` from its loaded module. An `index` of such a type shows inside the Route of an `index.tsx` beside it. Sibling routes sort by `meta.order`, a Route class's own `meta` included.

- [#952](https://github.com/gabeklein/expressive/pull/952) [`113606a`](https://github.com/gabeklein/expressive/commit/113606a12b16d731f0043e17ecb9bfbc992ab176) `pages` on a folder's Route lists the files and folders it routes, in order - plain names included, so they need no parentheses. A listed name without a page, or a route left out, fails generation. Set at runtime, it reorders or withholds pages. An `index.json` with `label`, `meta` and `pages` stands in for an `index.tsx` in a folder without a page of its own. A Route class already using a `pages` field, or a `[pages]` param, needs a rename; an `index.json` in a route folder is now read as this.

### Patch Changes

- [#955](https://github.com/gabeklein/expressive/pull/955) [`fd093ac`](https://github.com/gabeklein/expressive/commit/fd093ac2d8ef21d2bb8d87672a6ed5fc6c9165a6) `expressive dev build` no longer reports `@expressive/jsx` as loaded more than once for an app whose route files call `style()`.

- [#979](https://github.com/gabeklein/expressive/pull/979) [`da17953`](https://github.com/gabeklein/expressive/commit/da1795364de2fc58b84fd3c3304a88c7bb413a64) `expressive dev build` loads the app's route modules once instead of up to seven times across the client, server and prerender builds, which can halve the build of an app with many `.mdx` pages.

- [#950](https://github.com/gabeklein/expressive/pull/950) [`af11c25`](https://github.com/gabeklein/expressive/commit/af11c25bfc88d11140fe5511797a51395541dc3f) A page may extend a class it imports from a server module. `class TooLate extends Late {}` at a route module's top level, with `Late` an Error class from `api/` or a `_` module, failed route generation with "Class extends value undefined", breaking `expressive dev build`: generation loads server modules empty. They now load with a blank class for each class they export, refreshed in the dev server when the module is edited.
- Updated dependencies [[`00ce83b`](https://github.com/gabeklein/expressive/commit/00ce83bc6ff753527958ff60f07f960d978d8a13), [`57e6933`](https://github.com/gabeklein/expressive/commit/57e69339753c96c171f41e13242573e5720e8778), [`746e2ab`](https://github.com/gabeklein/expressive/commit/746e2abfb38ebc525175e35348a56f7e92611626), [`d89ec25`](https://github.com/gabeklein/expressive/commit/d89ec252a2ceaad6428603b2169a0136ecac0924), [`6152012`](https://github.com/gabeklein/expressive/commit/61520124f62f6206a6e615d887b15ad9f800fe6d), [`113606a`](https://github.com/gabeklein/expressive/commit/113606a12b16d731f0043e17ecb9bfbc992ab176), [`9983d4b`](https://github.com/gabeklein/expressive/commit/9983d4b56ed6bf07127ab866dcc80e44fb001c0c), [`05e7c0f`](https://github.com/gabeklein/expressive/commit/05e7c0fc89bcf1f9148e264a3912d7ece4fa13d2)]:
  - @expressive/cli@0.4.0
  - @expressive/dom@0.14.3
  - @expressive/jsx@0.2.4
  - @expressive/router@0.13.1
  - @expressive/rpc@0.6.2
  - @expressive/env@0.2.4

## 0.8.0

### Minor Changes

- [#923](https://github.com/gabeklein/expressive/pull/923) [`aad9620`](https://github.com/gabeklein/expressive/commit/aad96203815f7da522b84bddd2ac6ea754526318) Routes are explicit. This is a breaking change; the build names each rename as it fails.

  - `app/`: `(name).tsx` and `(name)/` route, and plain files and folders are code. A name starting with one `_`, in parentheses too, is reserved and fails; rename it. `__snapshots__` and other `__` names are left alone. A route module's `default` is its route - a function, a `Component`, or a `Route` class with `label`, `static paths()` and the `Index`, `Layout`, `Default`, `Fallback` and `Catch` hooks. The named `Page`, `Layout`, `Loading`, `Catch`, `Params`, `label`, `paths` and `Router` exports are gone.
  - `app/` URL params are `[name]` folders and files: `(order)/[id]/index.tsx` serves `/order/:id`, `(order)/[id].tsx` likewise, and `[...rest]` takes the rest of the path. Static names beside a param win, so `(order)/(new).tsx` and `(order)/[id]/(log).tsx` sit beside it. A route takes the params on its path as props - a `Route` class as fields whose initial value gives the type and default (`id = 0` a number, `page = 1` optional), a function page as the `[name]` module types them, else strings. Values arrive decoded, in `app/` and `api/` alike, each rest segment on its own; a segment that doesn't decode arrives as written, where `api/` answered 400. A route below a param declaring that field with another type or value fails generation, naming the module that sets it. The `params` field and the leaf-beside-folder detail are gone - `(x).tsx` beside an `(x)/` folder that routes anything fails; a `params` field fails generation, naming the `[name]` replacement. Move `params = { id: "" }` on `(x).tsx` to `(x)/[id].tsx` with `id = ""`, and on `(x)/index.tsx` to `(x)/[id]/index.tsx`. In development, a `Layout` that ignores its `children` while a file route below matches warns once.
  - Only a `Route` class frames. A folder `index` whose default is a function or a `Component` is that folder's page at its own path alone, like a leaf: the routes below render without it, inside the nearest Route above, so a list at `(order)/index.tsx` leaves `(order)/[id]/` alone. A function `index` that framed the routes below becomes a `Route` with `Layout({ children })`.
  - Beside an `api/` folder, `app/(api).tsx` and `app/(api)/` fail in any case - they would serve `/api`; a plain `app/api.tsx` or `app/api/` is code.
  - `<Route to="name" />` places a file route inside a Route's `Layout` or `render()`. Code routes belong in an overridden `render()`.
  - Paths are files. Any other navigation gets the app with a 404 status, and the nearest `Default` renders it.
  - Generation now runs the app's Vite plugins: in dev under the whole config, in a build those a build applies, less the host's own.
  - `api/`: `(name).ts` is an HTTP route, `index.ts` only gates its folder, and any other module is plain code - `_` means nothing. A gate or route may export helpers and classes beside what it serves; none of them is served, and the client imports only their types - an `Error` class a gate or route throws still crosses by id. An export that differs from a served name only by case, or `HEAD`, fails. Only the async functions the client imports from a plain module are served as calls, in dev too, and importing any other runtime name but an `Error` class fails. A client import of a `_` api module used to fail; now it opens a call like any other. Move verbs from `x.ts` to `(x).ts`, and from `x/index.ts` to `(x).ts` beside the folder.
  - `api/` params are `[name]` files and folders too, and `[...name].ts` a rest: `api/photo/[id].ts` serves `/api/photo/:id`. Handlers and gates read the params on their path from `this`, typed by the author - `export function GET(this: { id: string })` - always strings, a rest `string[]`; there are no numeric params or defaults. `export const Params` is gone and fails, naming the replacement. One param per folder, but for `[id].ts` beside `[id]/`. `Current.get().params` keeps the raw match.

- [#924](https://github.com/gabeklein/expressive/pull/924) [`057d7b8`](https://github.com/gabeklein/expressive/commit/057d7b89d9d0d18f36362dda5a60c4f6a3f1cf43) `_` modules in `app/` hold a route's server code beside it. In a route folder or `app/`, `_index.ts` is the folder's server module and `_name.ts` a named one - one file each, the name free; support code goes in `api/`. The async functions the client imports from a `_` module are calls, as from a plain `api/` module, at `POST <route path>/<function>` - a named module adds its name as a segment. In a `[name]/` folder the path takes the param as a segment, `POST /order/:id/total`: the calls and the module's gate read the matched params on `this`, gates above their own level's, and the client fills them from the page it calls from - a call from outside that folder's pages throws, naming the param. A `_` module in a `[...name]/` folder fails generation, and a module beside a param folder whose call a param path serves too fails the build, unless its folder routes a page, which the param never takes. Params on `this` are decoded, unvalidated client input. A param-path call is page-only, filled as it is made, and rejects anywhere else, a worker included. Calls to `api/` plain modules and `api/` folder gates now run with `this` set to their params, `{}` where there are none - it was `undefined`. A `_` module's `default` is a gate: `_index.ts`'s runs before every call in its folder and below, a named module's before its own, outermost first. `_` modules never reach the client bundle or a worker and are importable only from their own folder and below. A `_` module is an ES module (`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.mts`). Any `_` folder, `_.ts`, a `_` name that is no module, a `_` module or route name holding `"`, `:`, `*`, `#`, `?`, `%` or `\`, `(_name)`, and any link under `app/` - file or folder, wherever it points - fail generation; `_name.ts` beside a `(name)/` folder, a call under `/api` beside an `api/` folder or under `build.assetsDir`, a class gate and a gate with no call to gate fail the build, and in dev refuse that module's calls with a 500 while pages, `handle` and every other POST keep serving. `_` calls serve under a non-root `base`; pages don't yet. Breaking for entry plumbing: `compose()` from `@expressive/dev/server` takes its parts as one object, `compose(settings, { api, pages, modules })`, where it took `compose(settings, api, pages)` - `modules` being `app/`'s `_` modules. The build writes it; `compose(settings)` for tests is unchanged.

  Workers now import `api/` and `_` calls as stubs under the client's rules, where a worker build used to bundle their source - a worker that relied on running `api/` code itself must move that code out of `api/`. Server scripts - `_` modules and scripts under `api/` - never reach the client through Vite's module graph, emitted assets or asset inlining: the client and worker builds fail when one would be a chunk module, an emitted asset, or a `data:` URI in JS, CSS or HTML. Style preprocessors that read files themselves, plugins that emit their own output, and `publicDir` are outside that; other `api/` files stay out of chunks and emitted assets. Style files named `_name.scss` and the like are plain files, so Sass partials work in `app/`. In an `app/` project the dev server's dependency scan starts from route modules alone, so a dependency reached only through server code is no longer discovered for the browser. A module no route imports, such as a worker loaded by `new URL(..., import.meta.url)`, isn't in that startup scan; list it in `optimizeDeps.entries` to avoid a one-time reload. In dev, the library an error class extends (`HttpError` from `@expressive/dev/server`) resolves through the server environment, so a module's Error classes never add a client dependency.

- [#928](https://github.com/gabeklein/expressive/pull/928) [`95a3a96`](https://github.com/gabeklein/expressive/commit/95a3a966a3dce49b7896a39d45b5aa878de9e7da) Rename `goto` to `go` on `Route` and `Router`. `Router.go` now takes an absolute path or a history delta, so `router.go('/posts')` and `router.go(-1)` share one method. `Route.go` hands a number to the router, does nothing given a falsy target, and no longer defaults to the route itself: write `route.go('.')` for that. `@expressive/dev`'s `Route.go` follows, an object still setting the route's own `[name]` param. The history move is now the protected `step(delta)`, so a `Router` subclass that overrode `go(delta)` overrides `step` instead. The router's `Redirect` now throws as it is made when its target is empty, where it was silently ignored - write `new Redirect('.')` for the catching Route.

### Patch Changes

- Updated dependencies [[`f54a49f`](https://github.com/gabeklein/expressive/commit/f54a49f4019645d38b8598c084db2d58506144d5), [`95a3a96`](https://github.com/gabeklein/expressive/commit/95a3a966a3dce49b7896a39d45b5aa878de9e7da), [`aad9620`](https://github.com/gabeklein/expressive/commit/aad96203815f7da522b84bddd2ac6ea754526318), [`1ae12b4`](https://github.com/gabeklein/expressive/commit/1ae12b4c622f19ddd9a51b6482268bf306858b3a)]:
  - @expressive/jsx@0.2.2
  - @expressive/router@0.13.0

## 0.7.2

### Patch Changes

- [#921](https://github.com/gabeklein/expressive/pull/921) [`cedfe23`](https://github.com/gabeklein/expressive/commit/cedfe23dd3b84d9c9cc91c4161a45b512215d8e0) `expressive dev build` resolves `index.ts`'s imports with the app's `resolve` options, so aliases and `tsconfigPaths` work there as they do in dev.

## 0.7.1

### Patch Changes

- Updated dependencies [[`aff3af2`](https://github.com/gabeklein/expressive/commit/aff3af22007558c73e99519f0eb315bfaf695ece), [`510fe30`](https://github.com/gabeklein/expressive/commit/510fe305f29415cc0ede8ab78852f8660f11ba2d), [`7e49351`](https://github.com/gabeklein/expressive/commit/7e4935121984028da2d4c537d21a9d99687c57e2)]:
  - @expressive/dom@0.14.2
  - @expressive/mvc@0.100.0
  - @expressive/rpc@0.6.1
  - @expressive/cli@0.3.3
  - @expressive/env@0.2.3
  - @expressive/inspect@0.6.10
  - @expressive/jsx@0.2.1
  - @expressive/router@0.12.1

## 0.7.0

### Minor Changes

- [#826](https://github.com/gabeklein/expressive/pull/826) [`acedc87`](https://github.com/gabeklein/expressive/commit/acedc87b985dca9c4571e9de75840eef2051d62b) Server code moves out of `app/` into a root `api/` folder, `index.ts` takes one `handle` middleware, and routes use plain file names with a `Params` export. Old shapes fail the dev server and the build by name - the README's "From 0.6" section maps each one.

  **App shape**

  - `app/` is frontend only. `remote.ts` sidecars and `remote/` folders are gone; one left under `app/` fails, naming the `api/` module to move it to. A `remote/` folder holding pages is an ordinary route.
  - Plain names route in `app/` and `api/`: `about.tsx` serves `/about`, `api/hello.ts` serves `/api/hello`. A `_` name is private, with everything below it. `*.test.*`, `*.spec.*` and `.d.ts` files never route.
  - In `app/`, a file is a route when it exports `default`, `Page`, `Layout`, `Loading` or `Catch`; any other module is support code. A file beside a folder whose `index` serves the same path fails.
  - `(name)`, `[id]` and `[...]` names fail generation in one message naming what each became, then the plain files that route once renamed. Before upgrading, prefix every `api/` helper with `_` - a plain `api/` file is a route.

  **`api/` and calls**

  - `api/` serves HTTP routes under `/api`. A verb module exports `GET`, `POST`, `PUT`, `PATCH`, `DELETE` or `OPTIONS` (HEAD runs `GET`; another method is a 405 with `Allow`), or a `default` answering every method on its path and below - a returned function is a fetch handler called with `(request, env, ctx)`.
  - A folder `index.ts`'s `default` is its gate, run before everything below it, unmatched paths included. Its Models are in context until the request ends; throw to refuse, return a `Response` or fetch handler to answer, `Current.get().next()` to wrap.
  - Matching is exact, never backtracks; an unmatched path is a JSON 404, never the shell.
  - A call module exports async functions. The client imports them as typed stubs; a call is `POST /api/<module>/<name>` with a JSON body keyed by parameter name. A call file beside a folder of its name (`api/account.ts` beside `api/account/`) runs that folder's gates.
  - An `Error` subclass a call module exports rejects on the client as the same class.
  - In a build, only calls the client imports are callable; in dev, every call.
  - Routes read the request through `Current`: `params`, `json()`, `text()`, `send()`, `ctx`, `next`.
  - Failing the dev server and the build: a module mixing verbs and calls, calls in an `index.ts`, a call below a folder with `Params`, any other runtime export, a class gate, `app/api/` or `public/api/` beside `api/`, and a client import from a verb module or a `_` helper. A call named like a route in its folder fails the build and logs on a dev save.
  - In dev, an edit to a route or its helpers lands on the next request.

  **Pages, routes and defaults**

  - A route `default` class is route state: built before anything below renders, while the current screen holds. Its `new()` may await a call and throw `Redirect` or `NotFound`. `Layout`, the pages below and the folder's `Catch` render in its context. Its `render()` is unused - except a leaf Component `default`, which is the page.
  - A rebuilt default swaps in without remounting; the replaced one is destroyed once the navigation lands. Hot updates to render, `Page` or methods keep it.
  - Effects start only in the browser, never during server render or prerender.
  - A function `default` taking `route` (the 0.6 entry hook) fails generation. A class `default` that is neither a Model nor a Component throws, naming its route.
  - Thrown `Redirect` and `NotFound` reach the route's `Catch`; a folder `Catch` handles unmatched paths below it. Only a `Redirect` instance navigates - another error with a 3xx `status` reaches `Catch`. A `Redirect` to another origin or an unserved path loads that page in full.
  - Warnings: a leaf Model `default` without `Page`, and a function index `default` that never places its children while the module or folder has content below.
  - A static name wins over a param folder beside it.
  - Prerendering leaves pages that throw `Redirect` or `NotFound` to the browser and counts them in the summary; a page whose Model's async `new()` rejects is skipped with a warning; a `paths()` entry matching no route warns. A page whose `default` awaits a call is not prerendered.

  **Params and naming**

  - `export const Params = { … }` declares a route's URL params: keys are segments in order, values set type and default. `""` or `0` is required, another string or number is the bare path's default, `[] as string[]` takes the rest.
  - On a leaf, params follow its name; on a folder `index`, the whole folder moves below them. A leaf with a required param beside a folder of its name serves inside that folder.
  - A number that doesn't convert or a missing required segment doesn't match - the parent's `Catch` shows a 404, and the server answers 404.
  - Read with `import { Params } from "."` during render (subscribing) or while the level's `default` is built; a read elsewhere throws. `api/` verb modules declare and read `Params` the same way, across `await`.
  - A defaulted bare path prerenders like a static page. Edited `Params` hot-update.

  **`index.ts`, `handle`, `server.ts`, `index.dev.ts`**

  - `index.ts` default-exports `config({ target, port, handle })`, with `config` from `@expressive/dev`. Any other key fails by name.
  - `handle({ request, env, ctx, next })` wraps every request the host forwards - calls, routes, pages, static files. Return a `Response` to answer, nothing to pass, or wrap `next()`. It replaces `fetch` and `around`.
  - The built app - `handle`, `api/`, pages and the shell - comes in two shapes: `@expressive/dev/fetch`, `{ fetch(request, env?, ctx?) }`, and `@expressive/dev/node`, a Node request listener (node target). A root `server.ts` importing one becomes the server bundle's entry, its exports kept - `{ ...app, scheduled }` for Workers, `export default app` for Bun, `createServer(handler)` on Node. On Node they serve `dist/client`; on the fetch target, `env.ASSETS`. Only the server build has them - a client import fails the build, any import fails `expressive dev`, and a `server.ts` importing neither warns. On the fetch target, `index.ts` named exports beside a `server.ts` fail the build. Without `server.ts`, the default entries are unchanged.
  - `index.dev.ts`, when present, is read by `expressive dev` instead of `index.ts`: it imports the settings and sets `env()`, the bindings a host would pass. The build never reads it. `env` in `index.ts` or a `bindings` export fails.
  - On Node and in dev, `handle`'s `env` and `Current.get().env` are a read-only view over `env()`, `process.env` and `.env` (was `{}`); live objects from `env()` always come through. The fetch target passes the host's `env` as is.
  - `Env` from `@expressive/dev` carries the keys `expressive env` declares; augment it with `declare module "@expressive/dev" { interface Env { … } }`.
  - `compose(settings)` from `/server` builds the app for tests of `handle`.

  **Removed and moved exports**

  - Root: `hydrate` (import it from `@expressive/dom`) and the `NotFound` component. `Redirect` and `NotFound` are now rpc's error classes, beside the other `HttpError` classes; `config`, `Settings`, `HandleArgs` and `Env` join the root.
  - `/server`: `config` (now root), `AppConfig` (now `Settings`), `serve` (a `server.ts` with `createServer(handler)` over `/node`).
  - `/vite`: `runDev` and `DevOptions` - run `expressive dev`, or add `expressive()` with `@expressive/dom/vite` to a hand-written config.
  - The route exports `NotFound` and `Route.NotFound` - test `error instanceof NotFound` in `Catch`.
  - `index.ts`'s `fetch`, `around`, `scheduled` (now in `server.ts`), `remote` and `bindings`.

  **Behavior changes**

  - Calls are plain REST: no `x-expressive-call` header or `{ value }` envelope; call URLs no longer depend on the build.
  - Pages on every host: a GET or HEAD outside `build.assetsDir` gets its file or `<path>/index.html`, else the shell - 200 on a page route's path, 404 for a navigation no route matches, a bare 404 otherwise. A built app answers other methods with 404. Node served files and the shell for any method and path.
  - On the fetch target, pages come from `env.ASSETS` by default.
  - Node `^20.19.0 || >=22.12.0`, as Vite 8 requires.
  - `expressive dev` loads dom hot reload. In dev, Vite's own requests skip `handle`, and a request it passes that is neither a file nor a navigation goes on to Vite's middlewares.
  - In dev, errors from `api/` routes and gates show their message, and a 5xx after a `handle` that returned nothing warns to `return next()` inside the wrapper.
  - A custom `index.html`'s relative links resolve from the root in dev on a nested path, as in the build.
  - The generated entries resolve `@expressive/dom` and `@expressive/rpc` through dev, and the built node server imports neither, so pnpm and other isolated installs build and run with only `@expressive/dev` and `@expressive/mvc`.

### Patch Changes

- [#904](https://github.com/gabeklein/expressive/pull/904) [`ed84def`](https://github.com/gabeklein/expressive/commit/ed84def022923312395581018f8fd1ff36c7deb1) In dev, a server call made right after a save runs the saved module - it could run the previous version.

- [#907](https://github.com/gabeklein/expressive/pull/907) [`be5ddff`](https://github.com/gabeklein/expressive/commit/be5ddffee7d6d163935582957141ae924c02b7a6) A prerendered page now loads the route code its render used before hydrating, so a lazy page or layout renders without suspending mid-hydration. A layout part that reads state its page sets during render - a table of contents or heading beside the page - adopts the server markup instead of emptying and refilling it on load.
- Updated dependencies [[`e947b02`](https://github.com/gabeklein/expressive/commit/e947b022bb5f2155967263ccc1a96118bb76bbb5), [`acedc87`](https://github.com/gabeklein/expressive/commit/acedc87b985dca9c4571e9de75840eef2051d62b), [`ba113f9`](https://github.com/gabeklein/expressive/commit/ba113f951931008f238def9b2e453da09858e5b1), [`bf26bec`](https://github.com/gabeklein/expressive/commit/bf26bec88c7461567296551a498bb15247a4545d), [`7f5357b`](https://github.com/gabeklein/expressive/commit/7f5357be5e398e14c31df40604e1b1fdd4ff2e36), [`10138a9`](https://github.com/gabeklein/expressive/commit/10138a9081376ff1ffe09d1b80b74323cc92c0ea), [`bc06d57`](https://github.com/gabeklein/expressive/commit/bc06d5716887df2f2a2f0a5a101d16e8aaa51fa3), [`acedc87`](https://github.com/gabeklein/expressive/commit/acedc87b985dca9c4571e9de75840eef2051d62b), [`ee29a80`](https://github.com/gabeklein/expressive/commit/ee29a8044c2bfe03b17e55ce5d53aab491cf1900), [`e3ec763`](https://github.com/gabeklein/expressive/commit/e3ec7633195b84715596d54a659ff5bfc70dd31f), [`dcbc5fe`](https://github.com/gabeklein/expressive/commit/dcbc5fe5fea1461540ac2d948731780584bde88c), [`acedc87`](https://github.com/gabeklein/expressive/commit/acedc87b985dca9c4571e9de75840eef2051d62b), [`05ccee0`](https://github.com/gabeklein/expressive/commit/05ccee0cf21c619febd5a77f2031d60f32c8891e), [`3ab41ec`](https://github.com/gabeklein/expressive/commit/3ab41ec2a9e837ee46e986581c593bebe5e002a1), [`acedc87`](https://github.com/gabeklein/expressive/commit/acedc87b985dca9c4571e9de75840eef2051d62b), [`acedc87`](https://github.com/gabeklein/expressive/commit/acedc87b985dca9c4571e9de75840eef2051d62b)]:
  - @expressive/mvc@0.99.0
  - @expressive/jsx@0.2.0
  - @expressive/cli@0.3.2
  - @expressive/router@0.12.0
  - @expressive/rpc@0.6.0
  - @expressive/dom@0.14.1
  - @expressive/env@0.2.2
  - @expressive/inspect@0.6.9

## 0.6.0

### Minor Changes

- [#837](https://github.com/gabeklein/expressive/pull/837) [`65b13a0`](https://github.com/gabeklein/expressive/commit/65b13a0a7319b9dd1e67b53e255a07f0fbc7820e) `Redirect` from `@expressive/dev` is now the router's error rather than a component: `throw new Redirect(to)` from a page, a class `Page` or a Component's `new()`, and the route navigates - before reaching the folder's `Catch`.

- [#814](https://github.com/gabeklein/expressive/pull/814) [`d34e149`](https://github.com/gabeklein/expressive/commit/d34e149d176032b5dc16376f057aabdcba038e4f) Remove twins. A remote entry's default no longer reaches the client: there is no twin of it, no `route.remote`, no pooled Model classes, and no stream at `/.expressive/stream`. Methods on a default Model are no longer callable from the client, and a remote that exports a Model class now fails the build. A remote entry's default is now a function gate, run before each call through its folder: it refuses by throwing or by activating a Model whose `new()` fails, and the Models it activates are found by `get()` in the call. A class default - including a Model with `static key()`/`ttl` - fails the build.

### Patch Changes

- [#845](https://github.com/gabeklein/expressive/pull/845) [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f) `@expressive/dev` declares no import side effects, now that `@expressive/dom` registers nothing on import.

- [#845](https://github.com/gabeklein/expressive/pull/845) [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f) The JSX runtime moves from `@expressive/mvc/jsx-runtime` to `@expressive/jsx/jsx-runtime`. This covers:
  - `jsx`, `jsxs` and `jsxDEV`;
  - `Fragment`;
  - `host()` and `onElement`;
  - `childrenOf`, `isElement`, `typeOf` and `propsOf`;
  - the `JSX`, `Element` and `HostRuntime` types.

  `@expressive/mvc/jsx-runtime` becomes `@expressive/mvc/host`, keeping only the `Host` manifest and the host seams `resolver`, `methodOf` and `elements` - a custom host renames `declare module '@expressive/mvc/jsx-runtime'` and its imports of `resolver`, `methodOf` and `elements` to `@expressive/mvc/host`. `@expressive/mvc/jsx-dev-runtime` is removed. Portable components set `"jsxImportSource": "@expressive/jsx"` in place of `@expressive/mvc`.

  Every copy of `@expressive/jsx` in a realm shares one host registry, so an app that resolves two copies still has one host - and so do separately bundled apps on one page or in one process; a React app beside a dom app is not supported, and dom reports the foreign elements. A host that registers with the same `jsx` replaces its members; another `jsx` throws.

  Without a registered host, the runtime creates its own element instead of throwing "No JSX host is registered", and the introspection functions read it. `jsxDEV` marks the element with the compiler's `source`, and `onElement(hook)` reports each element as it is created.

  DOM element typing - intrinsics, events, `style`, and Model props through `LibraryManagedAttributes` - now comes from `@expressive/dom/jsx-runtime`. Apps on `@expressive/dom`, `@expressive/dev` or `@expressive/react` change nothing.

- Updated dependencies [[`03df04e`](https://github.com/gabeklein/expressive/commit/03df04efb4944132d9dbd94c321ed0adfa07e65a), [`0e07bda`](https://github.com/gabeklein/expressive/commit/0e07bda082b1a125d996236d501a202e880130f5), [`65b13a0`](https://github.com/gabeklein/expressive/commit/65b13a0a7319b9dd1e67b53e255a07f0fbc7820e), [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f), [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f), [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f), [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f), [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f), [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f), [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f), [`bd33e34`](https://github.com/gabeklein/expressive/commit/bd33e34af218dee798dcbca862b1ee8f21754393), [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f), [`1afeb40`](https://github.com/gabeklein/expressive/commit/1afeb40298921c57a3990a31e6ebdae5630fc152), [`1b9ca5e`](https://github.com/gabeklein/expressive/commit/1b9ca5e831c2e22f9f848a4d4840957640bf92de), [`b11932a`](https://github.com/gabeklein/expressive/commit/b11932a1c29ecfdb41a74f7418547ceb8675a48b), [`bd33e34`](https://github.com/gabeklein/expressive/commit/bd33e34af218dee798dcbca862b1ee8f21754393), [`65b13a0`](https://github.com/gabeklein/expressive/commit/65b13a0a7319b9dd1e67b53e255a07f0fbc7820e), [`3600c49`](https://github.com/gabeklein/expressive/commit/3600c493cffab48675bc6dbb4d47070a261e9942)]:
  - @expressive/mvc@0.98.0
  - @expressive/dom@0.14.0
  - @expressive/inspect@0.6.8
  - @expressive/jsx@0.1.0
  - @expressive/router@0.11.0
  - @expressive/rpc@0.5.2
  - @expressive/cli@0.3.1
  - @expressive/env@0.2.1

## 0.5.0

### Minor Changes

- [#759](https://github.com/gabeklein/expressive/pull/759) [`98cae4b`](https://github.com/gabeklein/expressive/commit/98cae4b03ae79d9d3da9b5835ab8c1bd198ce733) `.env` built in: `env` re-exported from `@expressive/dev` (prefixed keys in the browser), the same files fill `process.env` in dev, during `dev build` and at the built server's boot (`registerEnv` from `@expressive/dev/server` for scripts), Vite's mode follows `NODE_ENV`, and `expressive env` joins the command. `--no-env` on `expressive dev` and `dev build` skips filling `process.env`; `env` still reads the files. The built server's `dist/server/index.js` is now a boot file that defaults `NODE_ENV` to `production` and imports the app from `dist/server/app.js`.

- [#794](https://github.com/gabeklein/expressive/pull/794) [`c32f25f`](https://github.com/gabeklein/expressive/commit/c32f25f0ca27f58897f2a5b0eaf457fa09c81b49) The app's `fetch` gets `next()` as a fourth argument, resolving what the request gets without it - to return or rewrite. On Node it is the file, page or shell from `dist/client`, else 404; in dev, a `public/` file, else the shell as Vite transforms it; on the `fetch` target, 404, since static files are the host's there.

- [#792](https://github.com/gabeklein/expressive/pull/792) [`52e5bb8`](https://github.com/gabeklein/expressive/commit/52e5bb87b042bb40429c1d5388bba77308ffeda8) `expressive dev --port <n>` sets the dev server's port, over `index.ts`'s `port` and Vite's default.

- [#789](https://github.com/gabeklein/expressive/pull/789) [`6a9bf78`](https://github.com/gabeklein/expressive/commit/6a9bf7850d4af0087a38ef92c91abdd2db5738df) Route modules may export `label`, a string literal set as the generated Route's `label` for breadcrumbs, and the root `index.tsx` may export `Router`, a subclass of dev's `Router` mounted in its place.

### Patch Changes

- [#796](https://github.com/gabeklein/expressive/pull/796) [`0d6873a`](https://github.com/gabeklein/expressive/commit/0d6873a44c9e8e2bf3acf3f18fe97035c96e60f7) The Node server serves `.xml` and `.webmanifest` with their types, and a malformed path falls through to the shell instead of failing the request.

- [#790](https://github.com/gabeklein/expressive/pull/790) [`93e1dcb`](https://github.com/gabeklein/expressive/commit/93e1dcb6b76be66f34b6461afa76563ce4bd9fd0) `expressive dev` reloads the route tree when an edit changes it - an export added to or removed from a route module - not only when a file under `app/` is added or removed.

- [#793](https://github.com/gabeklein/expressive/pull/793) [`ab9838c`](https://github.com/gabeklein/expressive/commit/ab9838c3fadec5fafef6a4b01fd54291a88126fd) The server build no longer copies `public/` into `dist/server` - it is served from `dist/client`, where the client build puts it. Server code reading a public file resolves it from `../client/`.

- [#767](https://github.com/gabeklein/expressive/pull/767) [`7d7714b`](https://github.com/gabeklein/expressive/commit/7d7714bd6fb2e55a0c552ede262ac4c8b60142fc) `expressive` finds installed `@expressive/*` commands instead of a hard-coded list - help no longer lists packages that are not installed, and running one is an unknown command rather than an install hint.
- Updated dependencies [[`7d7714b`](https://github.com/gabeklein/expressive/commit/7d7714bd6fb2e55a0c552ede262ac4c8b60142fc), [`5c8e600`](https://github.com/gabeklein/expressive/commit/5c8e600b096550afafda77240dc037fbd2ceb88f), [`01bb54e`](https://github.com/gabeklein/expressive/commit/01bb54e41d6eedcbd769d4a30dc0ed93f7c6a5a5), [`c14891a`](https://github.com/gabeklein/expressive/commit/c14891a4eb16467f0f5b75ffe3e5622677b32863), [`92dcc2d`](https://github.com/gabeklein/expressive/commit/92dcc2d68a5751d9b344f044c11bab09a01d9bda), [`7d7714b`](https://github.com/gabeklein/expressive/commit/7d7714bd6fb2e55a0c552ede262ac4c8b60142fc), [`0d6873a`](https://github.com/gabeklein/expressive/commit/0d6873a44c9e8e2bf3acf3f18fe97035c96e60f7)]:
  - @expressive/cli@0.3.0
  - @expressive/dom@0.13.4
  - @expressive/env@0.2.0
  - @expressive/rpc@0.5.1

## 0.4.0

### Minor Changes

- [#777](https://github.com/gabeklein/expressive/pull/777) [`fd081ec`](https://github.com/gabeklein/expressive/commit/fd081eca6f5d898eb52da67c480f9fd657270f94) `config({ around(next, { request, env, ctx }) })` wraps every remote call and the app's `fetch` on each host - Node, the `fetch` target and dev - for per-request context such as a database session: `around: next => db.session(next)`.

- [#773](https://github.com/gabeklein/expressive/pull/773) [`5b5c802`](https://github.com/gabeklein/expressive/commit/5b5c8022f8d653aa35b2141e024d03c54a470971) Prerendering skips by page, not by folder. A `remote.ts` or `remote/` no longer leaves its folder and everything below it unrendered: every page renders at build, and remote stubs stop at the server there - calling a remote function or twin method, or reading a twin's values, aborts that page's render and leaves that page to the browser. A remote at the root of `app/`, shared by many screens, no longer disables prerendering for static pages beside it, and a seat no longer blocks pages under it that never read it. The build never runs server code.

- [#774](https://github.com/gabeklein/expressive/pull/774) [`54a571e`](https://github.com/gabeklein/expressive/commit/54a571e8a6902e0baedd38fac03239024fb92b46) `config({ fetch })` in `index.ts` gives the app its own routes, after remote calls and before static files, in the request's scope - on Node, in a build and in `expressive dev`. `config({ target: "fetch" })` builds `dist/server/index.js` as `export default { fetch }` with every dependency bundled, for a host that calls a module's `fetch`: remote calls, then the app's `fetch`, else 404. Its runtime ships as `@expressive/dev/fetch`, which the generated entry calls. Static files are the host's, forwarded by the app's `fetch`. The config's other members join the default export and `index.ts`'s named exports are re-exported; a named `bindings` export supplies `env` in dev and is left out of the build. The target serves remote functions only - a remote that default-exports a seat or exports a Model class fails the dev server and the build.

### Patch Changes

- Updated dependencies [[`54a571e`](https://github.com/gabeklein/expressive/commit/54a571e8a6902e0baedd38fac03239024fb92b46)]:
  - @expressive/rpc@0.5.0

## 0.3.1

### Patch Changes

- Updated dependencies [[`340759c`](https://github.com/gabeklein/expressive/commit/340759c8fa3a4b2b6b759e9082f8a731ee338ac2), [`b8fdacf`](https://github.com/gabeklein/expressive/commit/b8fdacf549835549513a899c49aee6122a494256)]:
  - @expressive/mvc@0.97.0
  - @expressive/router@0.10.7
  - @expressive/cli@0.2.3
  - @expressive/dom@0.13.2
  - @expressive/inspect@0.6.7
  - @expressive/rpc@0.4.4

## 0.3.0

### Minor Changes

- [#740](https://github.com/gabeklein/expressive/pull/740) [`238c830`](https://github.com/gabeklein/expressive/commit/238c830d33317aff19b0ea1a4a9d5af7b5632c66) `expressive dev build` now prerenders: each static page is rendered with `renderToString` into `dist/client/<path>/index.html`, and the client hydrates it. `--no-html` (or `runBuild(root, { html: false })`) opts out, and a failed prerender step warns and keeps the client-only build. Folders with a remote are left to the client. A `[param]` or `[...]` route module lists its pages with a `paths()` export. The empty shell is kept as `200.html`, which the built service falls back to. `hydrate` is exported beside `render`.

### Patch Changes

- [#740](https://github.com/gabeklein/expressive/pull/740) [`238c830`](https://github.com/gabeklein/expressive/commit/238c830d33317aff19b0ea1a4a9d5af7b5632c66) `expressive dev build` builds from the project's own `index.html` instead of the default shell.
- Updated dependencies [[`bd0183f`](https://github.com/gabeklein/expressive/commit/bd0183fe98b5b0085bbdacb74976bc745d218096), [`cf2e10b`](https://github.com/gabeklein/expressive/commit/cf2e10bb021364721007bf1102c76a53e8c67f25), [`0360067`](https://github.com/gabeklein/expressive/commit/0360067d50ff09d1cd72efdd5b3ee456151bfdd3), [`6711fd8`](https://github.com/gabeklein/expressive/commit/6711fd88de99b43fbb273fa0c78ebf6c6da7b414)]:
  - @expressive/dom@0.13.1
  - @expressive/mvc@0.96.0
  - @expressive/cli@0.2.2
  - @expressive/inspect@0.6.6
  - @expressive/router@0.10.6
  - @expressive/rpc@0.4.3

## 0.2.1

### Patch Changes

- Updated dependencies [[`e9dd129`](https://github.com/gabeklein/expressive/commit/e9dd12988a6d49cb72310905453519a21e05fb6b), [`977ffe0`](https://github.com/gabeklein/expressive/commit/977ffe03bbeabe44aeb744c1f2c8b4a4d7b2447d), [`14bab99`](https://github.com/gabeklein/expressive/commit/14bab993d532b7b4aea28565311d13b1d14f1575), [`b968a6d`](https://github.com/gabeklein/expressive/commit/b968a6d4eac9a3f2b4de09f77ca13941b9ac8294), [`829ff1c`](https://github.com/gabeklein/expressive/commit/829ff1ca06cab12636cd64c25f11805e67f09b4e)]:
  - @expressive/dom@0.13.0
  - @expressive/mvc@0.95.0
  - @expressive/cli@0.2.1
  - @expressive/inspect@0.6.5
  - @expressive/router@0.10.5
  - @expressive/rpc@0.4.2

## 0.2.0

### Minor Changes

- [#716](https://github.com/gabeklein/expressive/pull/716) [`356fbd2`](https://github.com/gabeklein/expressive/commit/356fbd24c6199d0edfe9696acbcf6b91ed0e3bda) **`expressive build` is now `expressive dev build`**, and bare `expressive` lists commands instead of starting the dev server - run `expressive dev`. The commands are built on `@expressive/cli`: `--help` and `help <command>` work at every level, and an unknown option is a usage error instead of being ignored.

  The `expressive` bin is shared: it also runs `expressive sql` when `@expressive/sql` is installed, and lists it as not installed otherwise.

  `expressive dev --no-inspect` runs without the `/__inspect` relay; `runDev` takes `{ inspect: false }` for the same.

### Patch Changes

- Updated dependencies [[`6cabc0b`](https://github.com/gabeklein/expressive/commit/6cabc0bccf7aab2f8b71da382b0fbc2a435fa30c), [`e71f3c9`](https://github.com/gabeklein/expressive/commit/e71f3c9b5d75c63f5efa44a15f3349ec9477afd7), [`a64f20c`](https://github.com/gabeklein/expressive/commit/a64f20c4a3a4b0b1e0c63ddd59fd2d7ba016b503), [`a64f20c`](https://github.com/gabeklein/expressive/commit/a64f20c4a3a4b0b1e0c63ddd59fd2d7ba016b503), [`0ba15e1`](https://github.com/gabeklein/expressive/commit/0ba15e14cddaa91acb635648e6f14d5f3ab2ba0e)]:
  - @expressive/cli@0.2.0
  - @expressive/dom@0.12.2
  - @expressive/rpc@0.4.1

## 0.1.5

### Patch Changes

- Updated dependencies [[`a6d2e6e`](https://github.com/gabeklein/expressive/commit/a6d2e6e8aed323e6e7dc74104a6bec8951d85656), [`a6d2e6e`](https://github.com/gabeklein/expressive/commit/a6d2e6e8aed323e6e7dc74104a6bec8951d85656)]:
  - @expressive/rpc@0.4.0

## 0.1.4

### Patch Changes

- [#661](https://github.com/gabeklein/expressive/pull/661) [`35f2d80`](https://github.com/gabeklein/expressive/commit/35f2d8084dc95ca542bc3c1eedef7a4caddb74d7) A folder's gate runs per request by default: its instance ends after the last call holding it, so a logout or revoked session takes effect on the next call. `static ttl` still caches one per key, and `set(null)` on it ends it early. dev keeps its seats for 300 seconds by default, as before.
- Updated dependencies [[`b7be047`](https://github.com/gabeklein/expressive/commit/b7be047c229a1bcaeb7906b660261e2b64edc584), [`f722198`](https://github.com/gabeklein/expressive/commit/f722198d8ae0b9fb99ad0c82e8d48c01f604085e), [`35f2d80`](https://github.com/gabeklein/expressive/commit/35f2d8084dc95ca542bc3c1eedef7a4caddb74d7), [`8503354`](https://github.com/gabeklein/expressive/commit/8503354dff1f64f65ec1f1d30e40c72c8fcc888b)]:
  - @expressive/mvc@0.94.5
  - @expressive/rpc@0.3.0

## 0.1.3

### Patch Changes

- [#678](https://github.com/gabeklein/expressive/pull/678) [`f59d49b`](https://github.com/gabeklein/expressive/commit/f59d49be2daeb6328b31196153290ec333ec7033) A route module's `export default Name` naming a class is read as its scope class, not as an entry hook.

- [#679](https://github.com/gabeklein/expressive/pull/679) [`ea0f0c6`](https://github.com/gabeklein/expressive/commit/ea0f0c63ea5d1a689084a6bc170f47087b0c05f0) Agents read each package's skill straight from `node_modules/@expressive/<pkg>/skills/`, so linking skills in with `skills experimental_sync` is no longer needed. Point an agent at them with a line in `AGENTS.md`, or `npx skills add gabeklein/expressive` for a small skill that says where they are. Skills now name each other in plain text (`expressive-mvc/component.md#props`) instead of linking a side-by-side install, and `@expressive/dev` drops its `skills` field.
- Updated dependencies [[`2e3f7c7`](https://github.com/gabeklein/expressive/commit/2e3f7c7c283b75ba2e64ffd2a58df9ab68cb4d58), [`782f0fc`](https://github.com/gabeklein/expressive/commit/782f0fc52c2b401b032d3dc3482f9e00c688f95a), [`bd24d3a`](https://github.com/gabeklein/expressive/commit/bd24d3adc98733f2f474bd959f8bde44e76cf3a3), [`9923150`](https://github.com/gabeklein/expressive/commit/9923150a93702b7e6bfb326af29889670b3f5f59), [`40a1ef0`](https://github.com/gabeklein/expressive/commit/40a1ef0ba97257ce936ff318b6768f600c2910e7), [`3042161`](https://github.com/gabeklein/expressive/commit/3042161db2e9c77999826f84cb9fc60a9736a3b2), [`ea0f0c6`](https://github.com/gabeklein/expressive/commit/ea0f0c63ea5d1a689084a6bc170f47087b0c05f0)]:
  - @expressive/dom@0.12.0
  - @expressive/router@0.10.4
  - @expressive/rpc@0.2.0
  - @expressive/mvc@0.94.3
  - @expressive/inspect@0.6.4

## 0.1.2

### Patch Changes

- [#673](https://github.com/gabeklein/expressive/pull/673) [`925f17e`](https://github.com/gabeklein/expressive/commit/925f17ef9c220739333a25dee528911a7a06e0ce) JSDoc on `Route`, `Router`, `NotFound`, `config`, `serve` and the `/vite` entry; the skill names what the root entry re-exports and links the router, dom and inspect skills.

- [#668](https://github.com/gabeklein/expressive/pull/668) [`f9eabf1`](https://github.com/gabeklein/expressive/commit/f9eabf14a39c91e069072dacbaff02657289685f) Declare the skills of dom, inspect, router and rpc in a `skills` field, so `skills sync` installs them for a project that only lists `@expressive/dev`.

- [#651](https://github.com/gabeklein/expressive/pull/651) [`173a60c`](https://github.com/gabeklein/expressive/commit/173a60ce8245f509da4a1735c4788472dea5462e) Ship each package's agent skill in the package, at `skills/expressive-<pkg>/SKILL.md`, so the docs an agent reads match the installed version. `npx skills experimental_sync` links them into `.claude/skills/` and `.agents/skills/`; `expressive-mvc` holds the core, and each package's skill links its siblings as installed side by side. On expressive.dev the skills move to `/llm/expressive-<pkg>/`, with the old `/llm/` paths redirecting.

- [#672](https://github.com/gabeklein/expressive/pull/672) [`f0e6e70`](https://github.com/gabeklein/expressive/commit/f0e6e7033237aef547d4088e69df1ced13e6880b) Skill corrections: inspect's `caught` kinds and `site`, rpc's `Redirect` status, router's guard rejection and `Redirect` timing, dom's status, dev's hand-written Vite config needing `inspect()`, and steps linking the mvc skill.

- [#668](https://github.com/gabeklein/expressive/pull/668) [`f9eabf1`](https://github.com/gabeklein/expressive/commit/f9eabf14a39c91e069072dacbaff02657289685f) Fix the skill's frontmatter, which was invalid YAML, so skill installers skipped it.
- Updated dependencies [[`5bda16e`](https://github.com/gabeklein/expressive/commit/5bda16e00c97200b7eca0d5073970fc0d8631f01), [`1ec8ba8`](https://github.com/gabeklein/expressive/commit/1ec8ba8fe5e2d765718937e45a4e3c890343092a), [`bc936ea`](https://github.com/gabeklein/expressive/commit/bc936eaa8126b9ec6918fb670ac36e6a626b2d1c), [`5fec34c`](https://github.com/gabeklein/expressive/commit/5fec34c05a268718f4dec2bdafd13de22264821c), [`11e3c48`](https://github.com/gabeklein/expressive/commit/11e3c48fbb1f27e80128a5209c5ad2ff099ddd64), [`173a60c`](https://github.com/gabeklein/expressive/commit/173a60ce8245f509da4a1735c4788472dea5462e), [`a8659ff`](https://github.com/gabeklein/expressive/commit/a8659ffa58dcdf836d01e104b8a2c1ef17b574f0), [`f0e6e70`](https://github.com/gabeklein/expressive/commit/f0e6e7033237aef547d4088e69df1ced13e6880b), [`f9eabf1`](https://github.com/gabeklein/expressive/commit/f9eabf14a39c91e069072dacbaff02657289685f)]:
  - @expressive/dom@0.11.0
  - @expressive/mvc@0.94.2
  - @expressive/router@0.10.3
  - @expressive/inspect@0.6.3
  - @expressive/rpc@0.1.1

## 0.1.1

### Patch Changes

- [#654](https://github.com/gabeklein/expressive-mvc/pull/654) [`bd67894`](https://github.com/gabeklein/expressive-mvc/commit/bd678942e7cb6a1688ff9ada6531624aa8dfd06d) Installs from npm. 0.1.0 was published with `workspace:^` ranges for `@expressive/dom`, `@expressive/rpc`, `@expressive/router` and `@expressive/inspect`, which npm cannot resolve outside this repo.

## 0.1.0

### Minor Changes

- [#644](https://github.com/gabeklein/expressive-mvc/pull/644) [`bdc4c77`](https://github.com/gabeklein/expressive-mvc/commit/bdc4c77db1ed0b52c26b0cba1ce03c306416d3d4) First release. `expressive dev` and `expressive build`: file-based routes from `app/` on `@expressive/dom` and `@expressive/router`, `remote.ts` sidecars served through `@expressive/rpc`, server Models seated per route folder, and a Node service in `dist/server`. Twins - server Models mirrored on the client - are experimental.

### Patch Changes

- Updated dependencies [[`ac9785c`](https://github.com/gabeklein/expressive-mvc/commit/ac9785cb36540a46c41c9a90ecf0b5adcb715edb), [`bdc4c77`](https://github.com/gabeklein/expressive-mvc/commit/bdc4c77db1ed0b52c26b0cba1ce03c306416d3d4)]:
  - @expressive/dom@0.10.1
  - @expressive/rpc@0.1.0
