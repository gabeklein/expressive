# @expressive/email

## 0.1.0

### Minor Changes

- [#1041](https://github.com/gabeklein/expressive/pull/1041) [`c5a94ec`](https://github.com/gabeklein/expressive/commit/c5a94ec51ea6e88df0402db591a3d18a9f60fa22) `lineHeight` in a `Css` map takes px as a number: above 4 is px, so `lineHeight: 20` is `20px`. Up to 4 stays a ratio, as `1.5`. An inline `style` is unchanged.

  Breaking: a number above 4 was a ratio. Write it as a string, `'6'`, to keep one.

- [#994](https://github.com/gabeklein/expressive/pull/994) [`489a6a6`](https://github.com/gabeklein/expressive/commit/489a6a6dd87c55c24d82f4c63a78f4bc9d885168) First release: write emails as `@expressive/dom` JSX and styles. `render()` turns the layout into tables with inlined styles and adds a plain-text part. On a page, `<Email>` previews the result.

### Patch Changes

- Updated dependencies [[`7f59cc6`](https://github.com/gabeklein/expressive/commit/7f59cc6a262b57676a7e887cf6ed774048d016a7), [`489a6a6`](https://github.com/gabeklein/expressive/commit/489a6a6dd87c55c24d82f4c63a78f4bc9d885168), [`ec2e561`](https://github.com/gabeklein/expressive/commit/ec2e561b4e266935ccefa10febd640b6a003e659), [`c5a94ec`](https://github.com/gabeklein/expressive/commit/c5a94ec51ea6e88df0402db591a3d18a9f60fa22), [`5af03f0`](https://github.com/gabeklein/expressive/commit/5af03f06dc8a32c8d71c37ff22b0983ba3c9a835), [`8c2cc7c`](https://github.com/gabeklein/expressive/commit/8c2cc7c2ce8d4a903367954a387b6fdfc9b816b1), [`1f7477a`](https://github.com/gabeklein/expressive/commit/1f7477a085f2f2db694b7bb7779ca2a9aeacc068), [`7daf58e`](https://github.com/gabeklein/expressive/commit/7daf58ee8c9730721fe5db1c4cc7cc5a8ff9dba8), [`301796f`](https://github.com/gabeklein/expressive/commit/301796f2251270ddacd4b893ca6d053ededf3acd), [`b3a70bd`](https://github.com/gabeklein/expressive/commit/b3a70bd6b3247190bea5fffc7807c6370fefc8a2), [`e65dee8`](https://github.com/gabeklein/expressive/commit/e65dee88b09694731d2a90cb3e0944005894b52d), [`1f9b92f`](https://github.com/gabeklein/expressive/commit/1f9b92f02e8b30950f1de7af4038aaab7824c890), [`83fcacf`](https://github.com/gabeklein/expressive/commit/83fcacf337f5effa872785d4a1425f8203d6ab84), [`84a2c51`](https://github.com/gabeklein/expressive/commit/84a2c51daf8b88375dfbcd7e7de528830d0efac2), [`1f7477a`](https://github.com/gabeklein/expressive/commit/1f7477a085f2f2db694b7bb7779ca2a9aeacc068), [`77c4814`](https://github.com/gabeklein/expressive/commit/77c481450ac1ee9f7964552b8dea2f61d1eeb7d4)]:
  - @expressive/dom@0.15.0
  - @expressive/mvc@0.101.0
