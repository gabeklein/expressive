# @expressive/cli

## 0.5.2

### Patch Changes

- [#1151](https://github.com/gabeklein/expressive/pull/1151) [`200a522`](https://github.com/gabeklein/expressive/commit/200a522a7b666a1a3ce89559cea10e759a351656) `main` calls a command what its package's `bin` does, in help, usage errors and the `bin` it looks for in a `peer`. A bundler renames classes, so a built `Sync` could be `sync$1` or `t`. Without a `bin` entry for the script, the class still names it.

## 0.5.1

### Patch Changes

- [#1112](https://github.com/gabeklein/expressive/pull/1112) [`12f1495`](https://github.com/gabeklein/expressive/commit/12f14958ebc0581518c6bce00c550976e53e9e96) `expressive dev build` exits when a page's module starts a timer as it loads, or a failed build leaves something running. It printed "Prerendered" and hung, stalling a CI deploy. What still runs gets five seconds to finish, then a line on stderr says it was cut off; a build that leaves nothing running exits at once, as before. A build that Vite's `build.watch` keeps going is left alone, and `runBuild` never ends its caller's process.

- [#1100](https://github.com/gabeklein/expressive/pull/1100) [`686f76b`](https://github.com/gabeklein/expressive/commit/686f76b938142911c339c18552655812bde4c1de) An unknown command in a shared bin names the packages that failed to load, as one may provide it. Before, `acme serve` said only that `serve` is unknown when `@acme/site`, which names itself `serve`, threw on import.

- [#1113](https://github.com/gabeklein/expressive/pull/1113) [`9c91422`](https://github.com/gabeklein/expressive/commit/9c91422f22a8e49555395b939f60e7749d7bb12e) `expressive dev` starts in a project whose parent folder has other `@expressive` packages. It refused, as `"expressive dev" is a different class in each of @expressive/dev, @expressive/web`. Where packages disagree on a command, the one in the `node_modules` nearest the working directory now runs - also over the package whose `expressive` was started. Two that disagree in the same `node_modules` still fail.
- Updated dependencies [[`6665fc1`](https://github.com/gabeklein/expressive/commit/6665fc1dec72399307bb525b2c41c1b666ff4ce6), [`f8b9eb3`](https://github.com/gabeklein/expressive/commit/f8b9eb32226a0856019abe36bf3c94d786dada11), [`cae7507`](https://github.com/gabeklein/expressive/commit/cae7507e5410c660a7ec0ba62dd6ce59931055d1), [`63d315a`](https://github.com/gabeklein/expressive/commit/63d315ab70fe86b34717971b260a8c8ff8aa7277), [`aaef3bf`](https://github.com/gabeklein/expressive/commit/aaef3bf2c181af5bae71f63f8f61395c0b1a5bab), [`837b025`](https://github.com/gabeklein/expressive/commit/837b025ca9ce97867666f9f40ccf87a994a95588), [`a5ece0e`](https://github.com/gabeklein/expressive/commit/a5ece0e1c062fc30384043c2337b301e860e6a1c), [`f443126`](https://github.com/gabeklein/expressive/commit/f443126571924f204fe1d67d8097108ca16317a7), [`865511f`](https://github.com/gabeklein/expressive/commit/865511ff006e7a43523e426d581fa6f3f937ee8b), [`755e2cf`](https://github.com/gabeklein/expressive/commit/755e2cf04bee57faa6b2537278b4bf2c603080cf), [`efb0475`](https://github.com/gabeklein/expressive/commit/efb047574cfdb32d51c37f6ddbd6547937e27f33), [`a74392e`](https://github.com/gabeklein/expressive/commit/a74392e213ac7e3bde184ad5f7d86bc0130b6aed)]:
  - @expressive/mvc@0.102.0

## 0.5.0

### Minor Changes

- [#996](https://github.com/gabeklein/expressive/pull/996) [`bfc0371`](https://github.com/gabeklein/expressive/commit/bfc0371030b1e64e6685177b8ea654e1b8a6c39d) `add(Class)` gives a command another Model's options and commands, with no subcommand name to type. The field holds that Model, filled with its own values, and help lists its options in their own section. `add(() => import("./module"))` loads the class when the command is reached, and adds nothing if the function resolves to `undefined`.

- [#998](https://github.com/gabeklein/expressive/pull/998) [`2b657c3`](https://github.com/gabeklein/expressive/commit/2b657c370a4f341be9cdcb4049cb733a805f27fa) Breaking: `main(import.meta, Type, { as })` takes a required `name`, what the package's command is called under the shared root. It was the package name without its scope, which is still used for installed packages that give none.

  The root now imports every member's bin before running a command, so a bin can set up a class that another package's command uses, and two packages may provide one command with the same class. Keep heavy imports inside `run()`. A bin that fails to import prints a warning on every run, and only its own command fails.

### Patch Changes

- Updated dependencies [[`e65dee8`](https://github.com/gabeklein/expressive/commit/e65dee88b09694731d2a90cb3e0944005894b52d), [`1f7477a`](https://github.com/gabeklein/expressive/commit/1f7477a085f2f2db694b7bb7779ca2a9aeacc068), [`77c4814`](https://github.com/gabeklein/expressive/commit/77c481450ac1ee9f7964552b8dea2f61d1eeb7d4)]:
  - @expressive/mvc@0.101.0

## 0.4.0

### Minor Changes

- [#961](https://github.com/gabeklein/expressive/pull/961) [`00ce83b`](https://github.com/gabeklein/expressive/commit/00ce83bc6ff753527958ff60f07f960d978d8a13) Help and usage errors no longer start Models held in plain fields at any depth - each class on the path is read from a bare instance first. `parse` and `valid` see only the value. Each class on the path is constructed twice per run, so keep side effects in `new()` or `run()`.

  `help` for a shared command's member works with arguments after `--`.

  Breaking: `run()` returning anything but nothing, a boolean or an exit code is an error instead of being printed.

## 0.3.3

### Patch Changes

- Updated dependencies [[`510fe30`](https://github.com/gabeklein/expressive/commit/510fe305f29415cc0ede8ab78852f8660f11ba2d)]:
  - @expressive/mvc@0.100.0

## 0.3.2

### Patch Changes

- [#810](https://github.com/gabeklein/expressive/pull/810) [`e3ec763`](https://github.com/gabeklein/expressive/commit/e3ec7633195b84715596d54a659ff5bfc70dd31f) Models held in a parent's fields now start after the parent's constructor args, before its `new()`. A child's `new()` sees the props and values its parent was given, and a parent whose args throw never starts its children. A function arg - and Component's `is` - sees field children set up, with their fields and instructions in place, but not yet started: their `new()`, `ready` handlers and effects run after it. An async arg holds field children's `ready` handlers and effects until it settles. In `@expressive/cli`, a command's field Models start once argv has filled the whole path.
- Updated dependencies [[`e947b02`](https://github.com/gabeklein/expressive/commit/e947b022bb5f2155967263ccc1a96118bb76bbb5), [`7f5357b`](https://github.com/gabeklein/expressive/commit/7f5357be5e398e14c31df40604e1b1fdd4ff2e36), [`10138a9`](https://github.com/gabeklein/expressive/commit/10138a9081376ff1ffe09d1b80b74323cc92c0ea), [`bc06d57`](https://github.com/gabeklein/expressive/commit/bc06d5716887df2f2a2f0a5a101d16e8aaa51fa3), [`acedc87`](https://github.com/gabeklein/expressive/commit/acedc87b985dca9c4571e9de75840eef2051d62b), [`ee29a80`](https://github.com/gabeklein/expressive/commit/ee29a8044c2bfe03b17e55ce5d53aab491cf1900), [`e3ec763`](https://github.com/gabeklein/expressive/commit/e3ec7633195b84715596d54a659ff5bfc70dd31f), [`dcbc5fe`](https://github.com/gabeklein/expressive/commit/dcbc5fe5fea1461540ac2d948731780584bde88c)]:
  - @expressive/mvc@0.99.0

## 0.3.1

### Patch Changes

- Updated dependencies [[`03df04e`](https://github.com/gabeklein/expressive/commit/03df04efb4944132d9dbd94c321ed0adfa07e65a), [`0e07bda`](https://github.com/gabeklein/expressive/commit/0e07bda082b1a125d996236d501a202e880130f5), [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f), [`bd33e34`](https://github.com/gabeklein/expressive/commit/bd33e34af218dee798dcbca862b1ee8f21754393), [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f), [`1afeb40`](https://github.com/gabeklein/expressive/commit/1afeb40298921c57a3990a31e6ebdae5630fc152), [`3600c49`](https://github.com/gabeklein/expressive/commit/3600c493cffab48675bc6dbb4d47070a261e9942)]:
  - @expressive/mvc@0.98.0

## 0.3.0

### Minor Changes

- [#767](https://github.com/gabeklein/expressive/pull/767) [`7d7714b`](https://github.com/gabeklein/expressive/commit/7d7714bd6fb2e55a0c552ede262ac4c8b60142fc) `main(import.meta, Type, { as })` makes a package a member of a command shared across packages: run as the entry, it roots `as` with its own command plus every installed package of its scope whose `bin` has an `as` entry - `filter` matches other names, `priority` orders the listing. Each member parses with its own copy of `@expressive/cli`. `main` now returns `Type` instead of a promise, for the bin to `export default`. A command class's own `static help` describes it in listings and atop its help; `help` is no longer required on `lazy` and `peer` commands.

## 0.2.3

### Patch Changes

- Updated dependencies [[`340759c`](https://github.com/gabeklein/expressive/commit/340759c8fa3a4b2b6b759e9082f8a731ee338ac2)]:
  - @expressive/mvc@0.97.0

## 0.2.2

### Patch Changes

- Updated dependencies [[`cf2e10b`](https://github.com/gabeklein/expressive/commit/cf2e10bb021364721007bf1102c76a53e8c67f25), [`0360067`](https://github.com/gabeklein/expressive/commit/0360067d50ff09d1cd72efdd5b3ee456151bfdd3), [`6711fd8`](https://github.com/gabeklein/expressive/commit/6711fd88de99b43fbb273fa0c78ebf6c6da7b414)]:
  - @expressive/mvc@0.96.0

## 0.2.1

### Patch Changes

- Updated dependencies [[`b968a6d`](https://github.com/gabeklein/expressive/commit/b968a6d4eac9a3f2b4de09f77ca13941b9ac8294), [`829ff1c`](https://github.com/gabeklein/expressive/commit/829ff1ca06cab12636cd64c25f11805e67f09b4e)]:
  - @expressive/mvc@0.95.0

## 0.2.0

### Minor Changes

- [#725](https://github.com/gabeklein/expressive/pull/725) [`6cabc0b`](https://github.com/gabeklein/expressive/commit/6cabc0bccf7aab2f8b71da382b0fbc2a435fa30c) **`cmd()` replaces `sub()`** and takes one object with exactly one of `from` (a class), `lazy` (an import of a module default-exporting the class), `peer` (another package) or `run` (inline). `help` is required for `lazy` and `peer`.

  **Several packages can share one command.** A `peer` resolves from the working directory and runs the default export of that package's `bin` entry named after the root command; missing, help marks it "not installed" and running it prints an install command. `main(import.meta, Root)` runs a command only when its module is the process entry, so a bin can also be imported as a peer.

  `help` in place of a command, or a group run alone, prints help and exits 0 - it exited 2. A command's `help` heads its own `--help`, and a list of commands ends with how to get help for one. A flag defaulting to `true` is listed as `--no-name`. A `Run` takes the invoked name for help text. The `@expressive/cli/bin` dispatcher is removed.

## 0.1.0

### Minor Changes

- [#704](https://github.com/gabeklein/expressive/pull/704) [`8a5138a`](https://github.com/gabeklein/expressive/commit/8a5138abab19ec9dc3df5277578f93642532a7cc) `sub()` routes subcommands by name - a class, a lazy loader or an inline command. Every class on the path is filled from argv before any `new()`; options may follow any level, and a name shared across levels is one option. `run()` waits for the path to be ready, and usage errors and `--help` abort before `new()`.

### Patch Changes

- Updated dependencies [[`b7be047`](https://github.com/gabeklein/expressive/commit/b7be047c229a1bcaeb7906b660261e2b64edc584)]:
  - @expressive/mvc@0.94.5
