# @expressive/web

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
