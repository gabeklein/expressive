# @expressive/env

## 0.4.0

### Minor Changes

- [#1076](https://github.com/gabeklein/expressive/pull/1076) [`6093d73`](https://github.com/gabeklein/expressive/commit/6093d733cd9922a47da9358a5687b5af906d6df6) Security: `expressive env` takes comments from `.env.example` alone. It copied those in `.env` and the other local files into `env.d.ts`, which is meant for git - an old password noted above a key went with them. Nor does a line of an unquoted multi-line value now pass for a key, as `"private_key": "…="` did.

  Move a comment you want on hover to `.env.example`. Look over a committed `env.d.ts` for text which came from a local file.

### Patch Changes

- Updated dependencies [[`6665fc1`](https://github.com/gabeklein/expressive/commit/6665fc1dec72399307bb525b2c41c1b666ff4ce6), [`12f1495`](https://github.com/gabeklein/expressive/commit/12f14958ebc0581518c6bce00c550976e53e9e96), [`f8b9eb3`](https://github.com/gabeklein/expressive/commit/f8b9eb32226a0856019abe36bf3c94d786dada11), [`686f76b`](https://github.com/gabeklein/expressive/commit/686f76b938142911c339c18552655812bde4c1de), [`cae7507`](https://github.com/gabeklein/expressive/commit/cae7507e5410c660a7ec0ba62dd6ce59931055d1), [`63d315a`](https://github.com/gabeklein/expressive/commit/63d315ab70fe86b34717971b260a8c8ff8aa7277), [`9c91422`](https://github.com/gabeklein/expressive/commit/9c91422f22a8e49555395b939f60e7749d7bb12e), [`aaef3bf`](https://github.com/gabeklein/expressive/commit/aaef3bf2c181af5bae71f63f8f61395c0b1a5bab), [`837b025`](https://github.com/gabeklein/expressive/commit/837b025ca9ce97867666f9f40ccf87a994a95588), [`a5ece0e`](https://github.com/gabeklein/expressive/commit/a5ece0e1c062fc30384043c2337b301e860e6a1c), [`f443126`](https://github.com/gabeklein/expressive/commit/f443126571924f204fe1d67d8097108ca16317a7), [`865511f`](https://github.com/gabeklein/expressive/commit/865511ff006e7a43523e426d581fa6f3f937ee8b), [`755e2cf`](https://github.com/gabeklein/expressive/commit/755e2cf04bee57faa6b2537278b4bf2c603080cf), [`efb0475`](https://github.com/gabeklein/expressive/commit/efb047574cfdb32d51c37f6ddbd6547937e27f33), [`a74392e`](https://github.com/gabeklein/expressive/commit/a74392e213ac7e3bde184ad5f7d86bc0130b6aed)]:
  - @expressive/mvc@0.102.0
  - @expressive/cli@0.5.1

## 0.3.0

### Minor Changes

- [#1007](https://github.com/gabeklein/expressive/pull/1007) [`3d9590d`](https://github.com/gabeklein/expressive/commit/3d9590d35a7bcbc4bec27fe4fb036b463fe2f2cb) `expressive env` writes the keys to a global type, `Expressive.Env`, which `Env` extends. An app gets them typed however `@expressive/env` was installed, where pnpm needed it as the app's own dependency. An `env.d.ts` from before still works, and the next run replaces it:

  ```diff
  - import "@expressive/env";
  -
  - declare module "@expressive/env" {
  + declare namespace Expressive {
  ```

### Patch Changes

- Updated dependencies [[`bfc0371`](https://github.com/gabeklein/expressive/commit/bfc0371030b1e64e6685177b8ea654e1b8a6c39d), [`2b657c3`](https://github.com/gabeklein/expressive/commit/2b657c370a4f341be9cdcb4049cb733a805f27fa), [`e65dee8`](https://github.com/gabeklein/expressive/commit/e65dee88b09694731d2a90cb3e0944005894b52d), [`1f7477a`](https://github.com/gabeklein/expressive/commit/1f7477a085f2f2db694b7bb7779ca2a9aeacc068), [`77c4814`](https://github.com/gabeklein/expressive/commit/77c481450ac1ee9f7964552b8dea2f61d1eeb7d4)]:
  - @expressive/cli@0.5.0
  - @expressive/mvc@0.101.0

## 0.2.4

### Patch Changes

- Updated dependencies [[`00ce83b`](https://github.com/gabeklein/expressive/commit/00ce83bc6ff753527958ff60f07f960d978d8a13)]:
  - @expressive/cli@0.4.0

## 0.2.3

### Patch Changes

- Updated dependencies [[`510fe30`](https://github.com/gabeklein/expressive/commit/510fe305f29415cc0ede8ab78852f8660f11ba2d)]:
  - @expressive/mvc@0.100.0
  - @expressive/cli@0.3.3

## 0.2.2

### Patch Changes

- Updated dependencies [[`e947b02`](https://github.com/gabeklein/expressive/commit/e947b022bb5f2155967263ccc1a96118bb76bbb5), [`7f5357b`](https://github.com/gabeklein/expressive/commit/7f5357be5e398e14c31df40604e1b1fdd4ff2e36), [`10138a9`](https://github.com/gabeklein/expressive/commit/10138a9081376ff1ffe09d1b80b74323cc92c0ea), [`bc06d57`](https://github.com/gabeklein/expressive/commit/bc06d5716887df2f2a2f0a5a101d16e8aaa51fa3), [`acedc87`](https://github.com/gabeklein/expressive/commit/acedc87b985dca9c4571e9de75840eef2051d62b), [`ee29a80`](https://github.com/gabeklein/expressive/commit/ee29a8044c2bfe03b17e55ce5d53aab491cf1900), [`e3ec763`](https://github.com/gabeklein/expressive/commit/e3ec7633195b84715596d54a659ff5bfc70dd31f), [`dcbc5fe`](https://github.com/gabeklein/expressive/commit/dcbc5fe5fea1461540ac2d948731780584bde88c)]:
  - @expressive/mvc@0.99.0
  - @expressive/cli@0.3.2

## 0.2.1

### Patch Changes

- Updated dependencies [[`03df04e`](https://github.com/gabeklein/expressive/commit/03df04efb4944132d9dbd94c321ed0adfa07e65a), [`0e07bda`](https://github.com/gabeklein/expressive/commit/0e07bda082b1a125d996236d501a202e880130f5), [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f), [`bd33e34`](https://github.com/gabeklein/expressive/commit/bd33e34af218dee798dcbca862b1ee8f21754393), [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f), [`1afeb40`](https://github.com/gabeklein/expressive/commit/1afeb40298921c57a3990a31e6ebdae5630fc152), [`3600c49`](https://github.com/gabeklein/expressive/commit/3600c493cffab48675bc6dbb4d47070a261e9942)]:
  - @expressive/mvc@0.98.0
  - @expressive/cli@0.3.1

## 0.2.0

### Minor Changes

- [#758](https://github.com/gabeklein/expressive/pull/758) [`92dcc2d`](https://github.com/gabeklein/expressive/commit/92dcc2d68a5751d9b344f044c11bab09a01d9bda) `expressive env` alone writes `env.d.ts` and warns of unset keys without failing - a setup step for `prepare` scripts. The Vite plugin no longer creates `env.d.ts` on dev start (it refreshes one that exists), defers to an earlier `env()` in the same config, and drops from a bundle when nothing reads `env`.

  `register()` copies the mode's `.env` files into `process.env` for dependencies that read it - call it before they load, or preload `@expressive/env/register` with `node --import`. Keys already set, and `NODE_ENV`, are left alone.

### Patch Changes

- [#767](https://github.com/gabeklein/expressive/pull/767) [`7d7714b`](https://github.com/gabeklein/expressive/commit/7d7714bd6fb2e55a0c552ede262ac4c8b60142fc) `expressive` finds installed `@expressive/*` commands instead of a hard-coded list - help no longer lists packages that are not installed, and running one is an unknown command rather than an install hint.
- Updated dependencies [[`7d7714b`](https://github.com/gabeklein/expressive/commit/7d7714bd6fb2e55a0c552ede262ac4c8b60142fc)]:
  - @expressive/cli@0.3.0

## 0.1.0

### Minor Changes

- [#736](https://github.com/gabeklein/expressive/pull/736) [`0b6998e`](https://github.com/gabeklein/expressive/commit/0b6998e79f7fc7521bbbacd973733d9ea609ebea) `expressive env` - `sync` writes `env.d.ts` from the `.env` files' key names and comments, `check` fails on unset keys or undeclared types, `list` shows each key's state and `file:line` without values, `read` pipes values, `write` sets `KEY=value` pairs or one from stdin, `unset` removes keys with their doc comments.

- [#735](https://github.com/gabeklein/expressive/pull/735) [`9ab5f91`](https://github.com/gabeklein/expressive/commit/9ab5f91d2112d5debbf69e121551a3acd9d3ebf7) New package: `env` reads the project's `.env` files, layered by mode under `process.env`, without writing `process.env`.

- [#737](https://github.com/gabeklein/expressive/pull/737) [`f0d4c38`](https://github.com/gabeklein/expressive/commit/f0d4c38e9b4ed6c78dc7a9eb0336cd1d0d2e485f) `env()` from `@expressive/env/vite` serves `env` to the client with only `PUBLIC_` keys - `prefix` changes or turns off the rule - and keeps `env.d.ts` current in dev.

### Patch Changes

- Updated dependencies [[`340759c`](https://github.com/gabeklein/expressive/commit/340759c8fa3a4b2b6b759e9082f8a731ee338ac2)]:
  - @expressive/mvc@0.97.0
  - @expressive/cli@0.2.3
