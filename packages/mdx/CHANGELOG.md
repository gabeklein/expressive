# @expressive/mdx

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
