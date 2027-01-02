# @expressive/mdx

## 0.2.2

### Patch Changes

- Updated dependencies [[`bfe3e21`](https://github.com/gabeklein/expressive/commit/bfe3e21f392d83fc80ea65be789608fc7659f43c), [`093ef3a`](https://github.com/gabeklein/expressive/commit/093ef3ab9df962e4d3152205d615a0e83438ea59), [`e9b112d`](https://github.com/gabeklein/expressive/commit/e9b112dbecf9c8025b4e2f8bc0a8d07392a9e00e), [`9d70f1c`](https://github.com/gabeklein/expressive/commit/9d70f1cf7219e839df11c6b9a01ddeb50e8d61b3)]:
  - @expressive/mvc@0.102.1
  - @expressive/web@0.3.0

## 0.2.1

### Patch Changes

- [#1081](https://github.com/gabeklein/expressive/pull/1081) [`aec7eda`](https://github.com/gabeklein/expressive/commit/aec7eda902ff37f100af1127dd0b90e6fec5d0cd) Installing no longer brings in a `toml` package with known vulnerabilities, which `npm audit` listed as three high advisories.

- [#1132](https://github.com/gabeklein/expressive/pull/1132) [`4dcb3e7`](https://github.com/gabeklein/expressive/commit/4dcb3e7a2d894e1f745618efa4e4a21d74518bc4) `NavLinks` puts each entry in an `<li>`, with the pages below it in the same one. Links sat straight in the `<ul>`, and a nested `<ul>` did too, which is invalid HTML.

  `Item` now gets the list of pages below it as `children`, as `Group` does. **Breaking**

  - An `Item` override renders `children`, or the pages below a page are hidden.
  - An `Item` or `Group` override puts its content in an `<li>` itself, as before, if its `List` is a `<ul>`.
  - A `List` override which is no list, such as a `<nav>`, overrides `Item` and `Group` too, without `<li>`.
  - CSS for `ul > a` or `ul > ul` no longer matches.

- Updated dependencies [[`6665fc1`](https://github.com/gabeklein/expressive/commit/6665fc1dec72399307bb525b2c41c1b666ff4ce6), [`12f1495`](https://github.com/gabeklein/expressive/commit/12f14958ebc0581518c6bce00c550976e53e9e96), [`f8b9eb3`](https://github.com/gabeklein/expressive/commit/f8b9eb32226a0856019abe36bf3c94d786dada11), [`cae7507`](https://github.com/gabeklein/expressive/commit/cae7507e5410c660a7ec0ba62dd6ce59931055d1), [`63d315a`](https://github.com/gabeklein/expressive/commit/63d315ab70fe86b34717971b260a8c8ff8aa7277), [`7592cb2`](https://github.com/gabeklein/expressive/commit/7592cb268f2e973863b83628c837dc546cfb9f76), [`589d532`](https://github.com/gabeklein/expressive/commit/589d53264d9bf6515d1cec9876dc3236d2a5fde2), [`865511f`](https://github.com/gabeklein/expressive/commit/865511ff006e7a43523e426d581fa6f3f937ee8b), [`21ad5c6`](https://github.com/gabeklein/expressive/commit/21ad5c66f977867273e02293ee48ad5fb9051218), [`aaef3bf`](https://github.com/gabeklein/expressive/commit/aaef3bf2c181af5bae71f63f8f61395c0b1a5bab), [`837b025`](https://github.com/gabeklein/expressive/commit/837b025ca9ce97867666f9f40ccf87a994a95588), [`97faf25`](https://github.com/gabeklein/expressive/commit/97faf25b760b86b02a3c16cc0d5910dc3ab64714), [`a5ece0e`](https://github.com/gabeklein/expressive/commit/a5ece0e1c062fc30384043c2337b301e860e6a1c), [`f443126`](https://github.com/gabeklein/expressive/commit/f443126571924f204fe1d67d8097108ca16317a7), [`ec1e5bb`](https://github.com/gabeklein/expressive/commit/ec1e5bb24919ad1aa0124d51bdacd8e9f9de6d75), [`865511f`](https://github.com/gabeklein/expressive/commit/865511ff006e7a43523e426d581fa6f3f937ee8b), [`e0987c2`](https://github.com/gabeklein/expressive/commit/e0987c2c06fc282fc7eab3d3d6746c9311db518e), [`82bb2e3`](https://github.com/gabeklein/expressive/commit/82bb2e3933fa51407e306914f3e3f4263dc489d6), [`de90b83`](https://github.com/gabeklein/expressive/commit/de90b830f87f5baa5b13901ef7c343b2bf85655c), [`4dcb3e7`](https://github.com/gabeklein/expressive/commit/4dcb3e7a2d894e1f745618efa4e4a21d74518bc4), [`755e2cf`](https://github.com/gabeklein/expressive/commit/755e2cf04bee57faa6b2537278b4bf2c603080cf), [`4fea0d0`](https://github.com/gabeklein/expressive/commit/4fea0d0d9d185d624205046221ad7f047978240a), [`30d548a`](https://github.com/gabeklein/expressive/commit/30d548a7bb8a60d8c2e5829e3245edd64d0051ab), [`13d01d5`](https://github.com/gabeklein/expressive/commit/13d01d53d33b5498948195f867a0e8fd3bc4beb4), [`a82d3ef`](https://github.com/gabeklein/expressive/commit/a82d3ef9c725019ebb49962143569c75d8cf09f5), [`efb0475`](https://github.com/gabeklein/expressive/commit/efb047574cfdb32d51c37f6ddbd6547937e27f33), [`9dbaafb`](https://github.com/gabeklein/expressive/commit/9dbaafbfe62101252c0c1c93551392c997471ee2), [`a74392e`](https://github.com/gabeklein/expressive/commit/a74392e213ac7e3bde184ad5f7d86bc0130b6aed), [`29a7cca`](https://github.com/gabeklein/expressive/commit/29a7cca176ad361cdffce7676f70de77ab5c1814)]:
  - @expressive/mvc@0.102.0
  - @expressive/web@0.2.0

## 0.2.0

### Minor Changes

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

- Updated dependencies [[`c5a94ec`](https://github.com/gabeklein/expressive/commit/c5a94ec51ea6e88df0402db591a3d18a9f60fa22), [`8c2cc7c`](https://github.com/gabeklein/expressive/commit/8c2cc7c2ce8d4a903367954a387b6fdfc9b816b1), [`b3a70bd`](https://github.com/gabeklein/expressive/commit/b3a70bd6b3247190bea5fffc7807c6370fefc8a2), [`e65dee8`](https://github.com/gabeklein/expressive/commit/e65dee88b09694731d2a90cb3e0944005894b52d), [`32efb9e`](https://github.com/gabeklein/expressive/commit/32efb9ef43447a3071df279aa8089384b1f90d4e), [`83fcacf`](https://github.com/gabeklein/expressive/commit/83fcacf337f5effa872785d4a1425f8203d6ab84), [`0c9130a`](https://github.com/gabeklein/expressive/commit/0c9130a3ff0fca308915548ff8f7b33ecf1d2620), [`b2b15d8`](https://github.com/gabeklein/expressive/commit/b2b15d82bb1a523153477545f5b5668d1bdfbd64), [`598740c`](https://github.com/gabeklein/expressive/commit/598740c676cf486498ece678ea1f0dd52237401b), [`1f7477a`](https://github.com/gabeklein/expressive/commit/1f7477a085f2f2db694b7bb7779ca2a9aeacc068), [`77c4814`](https://github.com/gabeklein/expressive/commit/77c481450ac1ee9f7964552b8dea2f61d1eeb7d4), [`c4f8bea`](https://github.com/gabeklein/expressive/commit/c4f8bea9d27a6702a61ef83592732ae0823622ad), [`412c56c`](https://github.com/gabeklein/expressive/commit/412c56c61821a33380cf324c214e9f3edc07de2e)]:
  - @expressive/web@0.1.0
  - @expressive/mvc@0.101.0

## 0.1.0

### Minor Changes

- [#974](https://github.com/gabeklein/expressive/pull/974) [`95147d1`](https://github.com/gabeklein/expressive/commit/95147d110989ed9cf93eb474d686a14affe63f69) On a screen without room for "On this page" beside the page, the bar it folds into names the section being read, taking over from each heading as it scrolls under. The list opens over the page instead of pushing it down, and closes on a link, a press elsewhere, Escape or tabbing out. Below 1280px but above 768px, a followed heading lands 24px under the bar rather than 84px - replacing `Contents` with something taller there needs a larger `--mdx-offset`.

  A followed heading too near the page's end to scroll up is now marked as the one being read, at any width.

- [#965](https://github.com/gabeklein/expressive/pull/965) [`ec5c37e`](https://github.com/gabeklein/expressive/commit/ec5c37e435bf0447122ec41fded1759ea2cc1ceb) First release: MDX pages for an `@expressive/dev` app. An `.mdx` file in a route folder is a page, its frontmatter the route's label and meta.

  - `Mdx` - a Route whose fields and methods are the components its pages render through, unstyled.
  - `Prose` - a look for reading, with `Tabs`, `Cards`, `Callout`, `Steps` and copyable, titled code blocks.
  - `Docs` - a documentation site around it: sidebar, page contents, search, theme switch, previous and next.

- [#967](https://github.com/gabeklein/expressive/pull/967) [`5007487`](https://github.com/gabeklein/expressive/commit/50074877bb824f0f2a4eb7334aa23a46d971ff29) Pages of a `Prose` or `Docs` section animate from one to the next: the content slides sideways and fades, one way for a later page and the other for an earlier one. The sidebar stays still, its marker glides to the new page, and "On this page" fades in place. Back returns to where the page was left, sliding too. It uses the browser's view transitions, only once the next page is ready to show, and not for readers who prefer reduced motion.

### Patch Changes

- Updated dependencies [[`fd093ac`](https://github.com/gabeklein/expressive/commit/fd093ac2d8ef21d2bb8d87672a6ed5fc6c9165a6), [`da17953`](https://github.com/gabeklein/expressive/commit/da1795364de2fc58b84fd3c3304a88c7bb413a64), [`00a5832`](https://github.com/gabeklein/expressive/commit/00a583234bd9fd8810eb7748e3294827697f318d), [`7e6273c`](https://github.com/gabeklein/expressive/commit/7e6273cd7ea3d5b0c5a7f67aac351ae5aeed89e9), [`af11c25`](https://github.com/gabeklein/expressive/commit/af11c25bfc88d11140fe5511797a51395541dc3f), [`113606a`](https://github.com/gabeklein/expressive/commit/113606a12b16d731f0043e17ecb9bfbc992ab176)]:
  - @expressive/dev@0.9.0
