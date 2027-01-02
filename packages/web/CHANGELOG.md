# @expressive/web

## 0.3.1

### Patch Changes

- Updated dependencies [[`19d9092`](https://github.com/gabeklein/expressive/commit/19d90920e7e3084a53a4af8ab55be72dfd35662e), [`67f1959`](https://github.com/gabeklein/expressive/commit/67f1959387a3ad7fefe57c93a55d2759df1b2f9c), [`9de1f52`](https://github.com/gabeklein/expressive/commit/9de1f52779b3a8e6bed5959e12bbbd8d4633f073), [`95e960b`](https://github.com/gabeklein/expressive/commit/95e960bba481040c41da957dad8550ab9fea8cfa)]:
  - @expressive/dev@0.13.0
  - @expressive/url@0.15.2
  - @expressive/mdx@0.2.2

## 0.3.0

### Minor Changes

- [#1174](https://github.com/gabeklein/expressive/pull/1174) [`9d70f1c`](https://github.com/gabeklein/expressive/commit/9d70f1cf7219e839df11c6b9a01ddeb50e8d61b3) Give the client one copy of `@expressive/rpc` where an app installs its own beside the one the host needs, and warn when their versions differ. `configure()` in the app's copy had no effect on the calls, which went through the other. Server code importing a second copy is refused, naming both versions and where they are, as its errors and `Current` would not be the host's.

### Patch Changes

- [#1178](https://github.com/gabeklein/expressive/pull/1178) [`bfe3e21`](https://github.com/gabeklein/expressive/commit/bfe3e21f392d83fc80ea65be789608fc7659f43c) Say in the README that the package has its guide for coding agents embedded, and where.

- [#1181](https://github.com/gabeklein/expressive/pull/1181) [`093ef3a`](https://github.com/gabeklein/expressive/commit/093ef3ab9df962e4d3152205d615a0e83438ea59) Fix three snags in a new app. `expressive dev` prepares the entity runtime up front, so the first page load no longer fails its first server call and reloads. An app without a `tsconfig.json` no longer prints `Failed to run dependency scan`. `expressive sql check` and `sync` also load imports without an extension, and ES modules in a package whose type is `commonjs`, on Node 22.15 or later.

- [#1177](https://github.com/gabeklein/expressive/pull/1177) [`e9b112d`](https://github.com/gabeklein/expressive/commit/e9b112dbecf9c8025b4e2f8bc0a8d07392a9e00e) Add `app.md` to the package's skill: one page to read before building a whole app, with a small working app and the rules it relies on.
- Updated dependencies [[`bfe3e21`](https://github.com/gabeklein/expressive/commit/bfe3e21f392d83fc80ea65be789608fc7659f43c), [`093ef3a`](https://github.com/gabeklein/expressive/commit/093ef3ab9df962e4d3152205d615a0e83438ea59), [`04c922f`](https://github.com/gabeklein/expressive/commit/04c922f5417553dbce735ca59ea5d985212953ac), [`0ee27e1`](https://github.com/gabeklein/expressive/commit/0ee27e1e0ab68e9f565181625bef8300c80313d2), [`9d70f1c`](https://github.com/gabeklein/expressive/commit/9d70f1cf7219e839df11c6b9a01ddeb50e8d61b3)]:
  - @expressive/mvc@0.102.1
  - @expressive/dev@0.12.0
  - @expressive/url@0.15.1
  - @expressive/mdx@0.2.2

## 0.2.0

### Minor Changes

- [#1074](https://github.com/gabeklein/expressive/pull/1074) [`7592cb2`](https://github.com/gabeklein/expressive/commit/7592cb268f2e973863b83628c837dc546cfb9f76) An `index.ts` in `api/` needs a gate, its `default`. Without pages, one that has none fails the build, and dev refuses its folder's requests. With pages it may hold calls, classes and types for them instead, and nothing else. A gate exported under another name, `gate` or `defualt`, guarded nothing and said nothing.

  Move helpers in an `index.ts` to another file, or give the folder a gate.

- [#1080](https://github.com/gabeklein/expressive/pull/1080) [`589d532`](https://github.com/gabeklein/expressive/commit/589d53264d9bf6515d1cec9876dc3236d2a5fde2) Dev passes `OPTIONS` to the app, as the build does. Vite answered it first, so a route's `OPTIONS`, a gate or `handle` never saw a preflight, and pages on other localhost ports could read replies the built server would keep from them.

  A page on another local port that calls the dev server needs CORS headers from the app, or `server.cors` in your Vite config.

- [#1125](https://github.com/gabeklein/expressive/pull/1125) [`97faf25`](https://github.com/gabeklein/expressive/commit/97faf25b760b86b02a3c16cc0d5910dc3ab64714) Security: a gate which returns anything but nothing, a `Response` or a fetch handler refuses the request, with a logged 500 naming its module or the path it guards. `return false` let it in, silently.

  Throw to refuse. Return nothing to pass: `() => void Session.new()`, or `() => { Session.new(); }`, not `() => Session.new()`. `route()` in `@expressive/rpc/http` reports others as a type error.

- [#1131](https://github.com/gabeklein/expressive/pull/1131) [`ec1e5bb`](https://github.com/gabeklein/expressive/commit/ec1e5bb24919ad1aa0124d51bdacd8e9f9de6d75) `handle` gets `settle(reply)`: it sends the reply at once, and resolves when its body has ended and all work handed over has settled. A session on its own client then stays open for it, `db.session(() => settle(next()), client)`, and the client can be released after.

- [#1132](https://github.com/gabeklein/expressive/pull/1132) [`4dcb3e7`](https://github.com/gabeklein/expressive/commit/4dcb3e7a2d894e1f745618efa4e4a21d74518bc4) `NavLinks` puts each entry in an `<li>`, with the pages below it in the same one. Links sat straight in the `<ul>`, and a nested `<ul>` did too, which is invalid HTML.

  `Item` now gets the list of pages below it as `children`, as `Group` does. **Breaking**

  - An `Item` override renders `children`, or the pages below a page are hidden.
  - An `Item` or `Group` override puts its content in an `<li>` itself, as before, if its `List` is a `<ul>`.
  - A `List` override which is no list, such as a `<nav>`, overrides `Item` and `Group` too, without `<li>`.
  - CSS for `ul > a` or `ul > ul` no longer matches.

- [#1115](https://github.com/gabeklein/expressive/pull/1115) [`13d01d5`](https://github.com/gabeklein/expressive/commit/13d01d53d33b5498948195f867a0e8fd3bc4beb4) Hot reload for server code keeps state. An edit runs that file and the files importing it, no others, and Models they made with `X.new()` stay live with the edited methods. A Model whose fields changed starts over, with those holding it. An edit to a table swaps it together with its connection, keeping its rows. The terminal says what started over, and takes Vite's shortcuts - `r` and enter starts everything over.

- [#1079](https://github.com/gabeklein/expressive/pull/1079) [`a82d3ef`](https://github.com/gabeklein/expressive/commit/a82d3ef9c725019ebb49962143569c75d8cf09f5) The built Node server listens on the variable `PORT`, as most hosts set it, over `port` from `index.ts`. On `SIGTERM` or `SIGINT` it takes no more requests, gives those it has up to five seconds, and exits. It died at once, and in a container, as process 1, ignored both. A root `server.ts` still does as it likes.

- [#1067](https://github.com/gabeklein/expressive/pull/1067) [`9dbaafb`](https://github.com/gabeklein/expressive/commit/9dbaafbfe62101252c0c1c93551392c997471ee2) Route params are plain values both ways. `route.match` gives each `:name` decoded, and `route.go({ name })` encodes it - `go({ id: "a/b" })` left the route, and `"a?b"` lost all after the `?`.

  Remove `decodeURIComponent` around a `match` value and `encodeURIComponent` around one given to `go`, or it runs twice. `match["*"]` stays as written in the URL, and so does a path string given to `go` or a link. `go` throws for an empty, `.` or `..` param, which a URL drops.

### Patch Changes

- [#1112](https://github.com/gabeklein/expressive/pull/1112) [`12f1495`](https://github.com/gabeklein/expressive/commit/12f14958ebc0581518c6bce00c550976e53e9e96) `expressive dev build` exits when a page's module starts a timer as it loads, or a failed build leaves something running. It printed "Prerendered" and hung, stalling a CI deploy. What still runs gets five seconds to finish, then a line on stderr says it was cut off; a build that leaves nothing running exits at once, as before. A build that Vite's `build.watch` keeps going is left alone, and `runBuild` never ends its caller's process.

- [#1126](https://github.com/gabeklein/expressive/pull/1126) [`865511f`](https://github.com/gabeklein/expressive/commit/865511ff006e7a43523e426d581fa6f3f937ee8b) A file saved again within 50 ms, as by a formatter on save, is no longer missed by the dev server.

- [#1089](https://github.com/gabeklein/expressive/pull/1089) [`21ad5c6`](https://github.com/gabeklein/expressive/commit/21ad5c66f977867273e02293ee48ad5fb9051218) `!important` works in `style()` maps and an element's `style` in the browser. The whole declaration was dropped there, while server output kept it.

- [#1090](https://github.com/gabeklein/expressive/pull/1090) [`e0987c2`](https://github.com/gabeklein/expressive/commit/e0987c2c06fc282fc7eab3d3d6746c9311db518e) `class Pack extends Style` typechecks. The published types gave `Style` as a type alone.

- [#1137](https://github.com/gabeklein/expressive/pull/1137) [`82bb2e3`](https://github.com/gabeklein/expressive/commit/82bb2e3933fa51407e306914f3e3f4263dc489d6) `Link` accepts the attributes of an anchor, such as `title`, `target` and `onMouseEnter`. Its published types left them out.

- [#1091](https://github.com/gabeklein/expressive/pull/1091) [`de90b83`](https://github.com/gabeklein/expressive/commit/de90b830f87f5baa5b13901ef7c343b2bf85655c) `NavLinks` renders no empty list under a section whose routes it leaves out, nor a group with nothing to list, and shows `/` for a page at the root without a label, whose link was empty.

- [#1078](https://github.com/gabeklein/expressive/pull/1078) [`4fea0d0`](https://github.com/gabeklein/expressive/commit/4fea0d0d9d185d624205046221ad7f047978240a) A build runs in a project whose `package.json` says `"type": "commonjs"`, as `npm init -y` now writes. Pages failed to prerender with `Unexpected token 'export'`, and `node dist/server/index.js` with `Unexpected token 'import'`. The server build now writes its own `dist/server/package.json`.

- [#1127](https://github.com/gabeklein/expressive/pull/1127) [`30d548a`](https://github.com/gabeklein/expressive/commit/30d548a7bb8a60d8c2e5829e3245edd64d0051ab) A page stays as it is while a server file it imports is edited, unless the calls it takes from there change. Every save of one reloaded the page or ran it again.

- [#1046](https://github.com/gabeklein/expressive/pull/1046) [`29a7cca`](https://github.com/gabeklein/expressive/commit/29a7cca176ad361cdffce7676f70de77ab5c1814) The optional `sharp` peer is now `>=0.35.5`. Earlier versions carry known vulnerabilities in the image libraries they bundle.
- Updated dependencies [[`6665fc1`](https://github.com/gabeklein/expressive/commit/6665fc1dec72399307bb525b2c41c1b666ff4ce6), [`12f1495`](https://github.com/gabeklein/expressive/commit/12f14958ebc0581518c6bce00c550976e53e9e96), [`bef6b9b`](https://github.com/gabeklein/expressive/commit/bef6b9b79864ecce9599ca926c51e1ee167c774a), [`f8b9eb3`](https://github.com/gabeklein/expressive/commit/f8b9eb32226a0856019abe36bf3c94d786dada11), [`686f76b`](https://github.com/gabeklein/expressive/commit/686f76b938142911c339c18552655812bde4c1de), [`cae7507`](https://github.com/gabeklein/expressive/commit/cae7507e5410c660a7ec0ba62dd6ce59931055d1), [`63d315a`](https://github.com/gabeklein/expressive/commit/63d315ab70fe86b34717971b260a8c8ff8aa7277), [`7592cb2`](https://github.com/gabeklein/expressive/commit/7592cb268f2e973863b83628c837dc546cfb9f76), [`589d532`](https://github.com/gabeklein/expressive/commit/589d53264d9bf6515d1cec9876dc3236d2a5fde2), [`9c91422`](https://github.com/gabeklein/expressive/commit/9c91422f22a8e49555395b939f60e7749d7bb12e), [`865511f`](https://github.com/gabeklein/expressive/commit/865511ff006e7a43523e426d581fa6f3f937ee8b), [`aaaef6a`](https://github.com/gabeklein/expressive/commit/aaaef6a9e1add59371e94e4d60999cbbaceeba28), [`df6ec0c`](https://github.com/gabeklein/expressive/commit/df6ec0c9a58e488dc26885bc3c9320403d5e28b0), [`e0689de`](https://github.com/gabeklein/expressive/commit/e0689dedb67a509340339039a3560ec741a989e8), [`21ad5c6`](https://github.com/gabeklein/expressive/commit/21ad5c66f977867273e02293ee48ad5fb9051218), [`aaef3bf`](https://github.com/gabeklein/expressive/commit/aaef3bf2c181af5bae71f63f8f61395c0b1a5bab), [`6093d73`](https://github.com/gabeklein/expressive/commit/6093d733cd9922a47da9358a5687b5af906d6df6), [`837b025`](https://github.com/gabeklein/expressive/commit/837b025ca9ce97867666f9f40ccf87a994a95588), [`97faf25`](https://github.com/gabeklein/expressive/commit/97faf25b760b86b02a3c16cc0d5910dc3ab64714), [`a5ece0e`](https://github.com/gabeklein/expressive/commit/a5ece0e1c062fc30384043c2337b301e860e6a1c), [`f443126`](https://github.com/gabeklein/expressive/commit/f443126571924f204fe1d67d8097108ca16317a7), [`ec1e5bb`](https://github.com/gabeklein/expressive/commit/ec1e5bb24919ad1aa0124d51bdacd8e9f9de6d75), [`874d597`](https://github.com/gabeklein/expressive/commit/874d597ee4c079b74fd9331d42dd81b07c344bc3), [`865511f`](https://github.com/gabeklein/expressive/commit/865511ff006e7a43523e426d581fa6f3f937ee8b), [`e0987c2`](https://github.com/gabeklein/expressive/commit/e0987c2c06fc282fc7eab3d3d6746c9311db518e), [`82bb2e3`](https://github.com/gabeklein/expressive/commit/82bb2e3933fa51407e306914f3e3f4263dc489d6), [`d233890`](https://github.com/gabeklein/expressive/commit/d233890b65892e8bb1a3d9e631a7e7155a076e87), [`aec7eda`](https://github.com/gabeklein/expressive/commit/aec7eda902ff37f100af1127dd0b90e6fec5d0cd), [`de90b83`](https://github.com/gabeklein/expressive/commit/de90b830f87f5baa5b13901ef7c343b2bf85655c), [`4dcb3e7`](https://github.com/gabeklein/expressive/commit/4dcb3e7a2d894e1f745618efa4e4a21d74518bc4), [`2b9df30`](https://github.com/gabeklein/expressive/commit/2b9df3032e3072bdea952697589d5919079ab9d4), [`755e2cf`](https://github.com/gabeklein/expressive/commit/755e2cf04bee57faa6b2537278b4bf2c603080cf), [`67784e9`](https://github.com/gabeklein/expressive/commit/67784e917ec995aa9b298cfeec855e191cf998bb), [`36b08dc`](https://github.com/gabeklein/expressive/commit/36b08dcaf23cc9fbae665474dffcd51056d70d68), [`e1c36c8`](https://github.com/gabeklein/expressive/commit/e1c36c852552dba5e43c654ce59ec823b44e1140), [`8ff573c`](https://github.com/gabeklein/expressive/commit/8ff573c0d029292b3be760bdba0312f02874dd0b), [`4fea0d0`](https://github.com/gabeklein/expressive/commit/4fea0d0d9d185d624205046221ad7f047978240a), [`30d548a`](https://github.com/gabeklein/expressive/commit/30d548a7bb8a60d8c2e5829e3245edd64d0051ab), [`13d01d5`](https://github.com/gabeklein/expressive/commit/13d01d53d33b5498948195f867a0e8fd3bc4beb4), [`a82d3ef`](https://github.com/gabeklein/expressive/commit/a82d3ef9c725019ebb49962143569c75d8cf09f5), [`58e40fc`](https://github.com/gabeklein/expressive/commit/58e40fcf5f1433fa83b976ab44b51bbf76d283f2), [`efb0475`](https://github.com/gabeklein/expressive/commit/efb047574cfdb32d51c37f6ddbd6547937e27f33), [`9dbaafb`](https://github.com/gabeklein/expressive/commit/9dbaafbfe62101252c0c1c93551392c997471ee2), [`a74392e`](https://github.com/gabeklein/expressive/commit/a74392e213ac7e3bde184ad5f7d86bc0130b6aed)]:
  - @expressive/mvc@0.102.0
  - @expressive/cli@0.5.1
  - @expressive/dev@0.11.0
  - @expressive/dom@0.15.1
  - @expressive/env@0.4.0
  - @expressive/url@0.15.0
  - @expressive/mdx@0.2.1

## 0.1.0

### Minor Changes

- [#1041](https://github.com/gabeklein/expressive/pull/1041) [`c5a94ec`](https://github.com/gabeklein/expressive/commit/c5a94ec51ea6e88df0402db591a3d18a9f60fa22) `lineHeight` in a `Css` map takes px as a number: above 4 is px, so `lineHeight: 20` is `20px`. Up to 4 stays a ratio, as `1.5`. An inline `style` is unchanged.

  Breaking: a number above 4 was a ratio. Write it as a string, `'6'`, to keep one.

- [#1011](https://github.com/gabeklein/expressive/pull/1011) [`8c2cc7c`](https://github.com/gabeklein/expressive/commit/8c2cc7c2ce8d4a903367954a387b6fdfc9b816b1) The root route's `Frame` can return the whole document - `<html>`, `<head>` and `<body>` around `{children}` - in place of an `index.html`.

  - Every page opens in it, prerendered or not. In the browser its attributes and head tags stay live, as `<html lang={this.locale}>`.
  - `<script src="./theme.ts">` in its head is bundled on its own and runs before the first paint, or after parsing with `type="module"`.
  - `@expressive/dom`: `<html>`, `<head>` and `<body>` rendered below a container now stand for the document's own, where they made stray elements. `renderToString` takes `shell`, returning what they say.
  - `@expressive/dev`: `Platform.page` is handed `document`, and `Built` has one, rendering what surrounds every page through the platform's `/render`.

- [#1008](https://github.com/gabeklein/expressive/pull/1008) [`b3a70bd`](https://github.com/gabeklein/expressive/commit/b3a70bd6b3247190bea5fffc7807c6370fefc8a2) The innermost `<title>`, `<meta>` or canonical link wins. A page's tag replaces its layout's and `index.html`'s for the same `name` or `property`, whichever mounted first, and the one replaced leaves the document until the page unmounts. Prerendered pages and `renderToString` follow the same rule. A host's `portaled` is now also called when a portal updates, hides, shows and unmounts.

- [#1031](https://github.com/gabeklein/expressive/pull/1031) [`0c9130a`](https://github.com/gabeklein/expressive/commit/0c9130a3ff0fca308915548ff8f7b33ecf1d2620) A Route's `Layout` hook is now `Frame`: it wraps what the route shows, up to the whole document at the root. Rename the method, and its `_Layout` styles to `_Frame`:

  ```diff
  - Layout({ children }) {
  + Frame({ children }) {
  ```

  - `Prose` and `Docs` from `@expressive/mdx` renamed theirs too.
  - A Route file still declaring `Layout` fails generation, naming the file.
  - A component of your own named `Frame` on an `Mdx` route is now its frame - rename it.

- [#1040](https://github.com/gabeklein/expressive/pull/1040) [`c4f8bea`](https://github.com/gabeklein/expressive/commit/c4f8bea9d27a6702a61ef83592732ae0823622ad) `<img src="./harbor.jpg" />`, or `![](./harbor.jpg)` in MDX, builds the image beside its module: `width` and `height`, lazy loading, and with `sharp` installed, WebP copies at several widths and a blurred preview in the HTML. Props on the element win. A `src` that starts with `/`, is a URL or is an expression is left as written.

  A relative literal `src` was passed to the page as written, and now fails where it names no file.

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

- [#1025](https://github.com/gabeklein/expressive/pull/1025) [`32efb9e`](https://github.com/gabeklein/expressive/commit/32efb9ef43447a3071df279aa8089384b1f90d4e) A page a `Frame` places with `<Route to="name" />` is no longer rebuilt, losing what was typed in it, when a conditional element ahead of it appears or goes.

- [#1026](https://github.com/gabeklein/expressive/pull/1026) [`83fcacf`](https://github.com/gabeklein/expressive/commit/83fcacf337f5effa872785d4a1425f8203d6ab84) A `Portal`, `<title>`, `<meta>` or `<link>` which first appears while a `fallback` covers it stays off the page until the content shows, then takes its place among the others. A tag was missing from the head until the next render, and a portal showed early. Portals of nested boundaries, and of a fallback, now follow the boundary around them.

- [#1043](https://github.com/gabeklein/expressive/pull/1043) [`b2b15d8`](https://github.com/gabeklein/expressive/commit/b2b15d82bb1a523153477545f5b5668d1bdfbd64) In dev, `api/` keeps working after its database tables are edited. A changed field or method on one could fail every query across a relation until the server restarted, any edit could fail with `already has assigned connection` where tables and connection sit in separate files, and `on` hooks could run twice.

  For now, an edit to server code reloads all of the app's server modules, in-memory state included, where one to a module exporting only classes used to patch them in place. Classes in the browser still are.

- [#1015](https://github.com/gabeklein/expressive/pull/1015) [`598740c`](https://github.com/gabeklein/expressive/commit/598740c676cf486498ece678ea1f0dd52237401b) An app compiles JSX source from another package, such as a monorepo's shared components, where that package doesn't install `@expressive/web` or `@expressive/mvc`. Under pnpm's and Bun's isolated installs it failed to resolve `@expressive/web/jsx-runtime`. Every package the app bundles now shares the app's own copy of each, one with another version installed too.
- Updated dependencies [[`7f59cc6`](https://github.com/gabeklein/expressive/commit/7f59cc6a262b57676a7e887cf6ed774048d016a7), [`489a6a6`](https://github.com/gabeklein/expressive/commit/489a6a6dd87c55c24d82f4c63a78f4bc9d885168), [`ec2e561`](https://github.com/gabeklein/expressive/commit/ec2e561b4e266935ccefa10febd640b6a003e659), [`bfc0371`](https://github.com/gabeklein/expressive/commit/bfc0371030b1e64e6685177b8ea654e1b8a6c39d), [`2b657c3`](https://github.com/gabeklein/expressive/commit/2b657c370a4f341be9cdcb4049cb733a805f27fa), [`c5a94ec`](https://github.com/gabeklein/expressive/commit/c5a94ec51ea6e88df0402db591a3d18a9f60fa22), [`3ad62b4`](https://github.com/gabeklein/expressive/commit/3ad62b455634c015f7c9665979b3b2167e34cbe9), [`4a85fdc`](https://github.com/gabeklein/expressive/commit/4a85fdcd62a85659812b9d49cfe09e118dc5ddcf), [`e8ad42d`](https://github.com/gabeklein/expressive/commit/e8ad42da176d213369098efd2b93fd0ab6538157), [`6bef014`](https://github.com/gabeklein/expressive/commit/6bef014efaac804177540aa37ea7e30a8f8bd07a), [`2bf4d49`](https://github.com/gabeklein/expressive/commit/2bf4d49ab48ff36aac9bdb74b770cf27d721f016), [`9fc9ac1`](https://github.com/gabeklein/expressive/commit/9fc9ac1d6eb1efcb00fa7c9d25b0f9325aba8b33), [`7180c0e`](https://github.com/gabeklein/expressive/commit/7180c0e4247091697edca86e409d96d72393173c), [`5af03f0`](https://github.com/gabeklein/expressive/commit/5af03f06dc8a32c8d71c37ff22b0983ba3c9a835), [`77c4814`](https://github.com/gabeklein/expressive/commit/77c481450ac1ee9f7964552b8dea2f61d1eeb7d4), [`8c2cc7c`](https://github.com/gabeklein/expressive/commit/8c2cc7c2ce8d4a903367954a387b6fdfc9b816b1), [`1f7477a`](https://github.com/gabeklein/expressive/commit/1f7477a085f2f2db694b7bb7779ca2a9aeacc068), [`3d9590d`](https://github.com/gabeklein/expressive/commit/3d9590d35a7bcbc4bec27fe4fb036b463fe2f2cb), [`7daf58e`](https://github.com/gabeklein/expressive/commit/7daf58ee8c9730721fe5db1c4cc7cc5a8ff9dba8), [`3c95710`](https://github.com/gabeklein/expressive/commit/3c95710592a0b56023ed820b2cb65ebd5e601c71), [`301796f`](https://github.com/gabeklein/expressive/commit/301796f2251270ddacd4b893ca6d053ededf3acd), [`b3a70bd`](https://github.com/gabeklein/expressive/commit/b3a70bd6b3247190bea5fffc7807c6370fefc8a2), [`136ee8e`](https://github.com/gabeklein/expressive/commit/136ee8e248d4e541d2d6da865f140482833e698e), [`e65dee8`](https://github.com/gabeklein/expressive/commit/e65dee88b09694731d2a90cb3e0944005894b52d), [`1f9b92f`](https://github.com/gabeklein/expressive/commit/1f9b92f02e8b30950f1de7af4038aaab7824c890), [`32efb9e`](https://github.com/gabeklein/expressive/commit/32efb9ef43447a3071df279aa8089384b1f90d4e), [`83fcacf`](https://github.com/gabeklein/expressive/commit/83fcacf337f5effa872785d4a1425f8203d6ab84), [`84a2c51`](https://github.com/gabeklein/expressive/commit/84a2c51daf8b88375dfbcd7e7de528830d0efac2), [`0c9130a`](https://github.com/gabeklein/expressive/commit/0c9130a3ff0fca308915548ff8f7b33ecf1d2620), [`77c4814`](https://github.com/gabeklein/expressive/commit/77c481450ac1ee9f7964552b8dea2f61d1eeb7d4), [`b2b15d8`](https://github.com/gabeklein/expressive/commit/b2b15d82bb1a523153477545f5b5668d1bdfbd64), [`598740c`](https://github.com/gabeklein/expressive/commit/598740c676cf486498ece678ea1f0dd52237401b), [`1f7477a`](https://github.com/gabeklein/expressive/commit/1f7477a085f2f2db694b7bb7779ca2a9aeacc068), [`77c4814`](https://github.com/gabeklein/expressive/commit/77c481450ac1ee9f7964552b8dea2f61d1eeb7d4), [`412c56c`](https://github.com/gabeklein/expressive/commit/412c56c61821a33380cf324c214e9f3edc07de2e)]:
  - @expressive/dom@0.15.0
  - @expressive/cli@0.5.0
  - @expressive/dev@0.10.0
  - @expressive/mdx@0.2.0
  - @expressive/env@0.3.0
  - @expressive/mvc@0.101.0
  - @expressive/url@0.14.0
