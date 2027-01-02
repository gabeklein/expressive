# @expressive/steps

## 0.1.12

### Patch Changes

- [#1166](https://github.com/gabeklein/expressive/pull/1166) [`f3997b4`](https://github.com/gabeklein/expressive/commit/f3997b492a7627d17136c2e6387e3d7470f0b60f) JSDoc and the skill now carry what only the repository's reference pages said: pending values, steering a run in progress, gate re-entry, which hooks fire. `then.signal` is documented as it behaves - an outside `then.end()` does not abort it.
- Updated dependencies [[`bfe3e21`](https://github.com/gabeklein/expressive/commit/bfe3e21f392d83fc80ea65be789608fc7659f43c)]:
  - @expressive/mvc@0.102.1

## 0.1.11

### Patch Changes

- [#1084](https://github.com/gabeklein/expressive/pull/1084) [`b8a8a58`](https://github.com/gabeklein/expressive/commit/b8a8a58b00433400c1dedcd5504c0a0a5731606b) Fix `then.abort()` after `then.stop()` undoing nothing while a step settles. It now unwinds the run with status `aborted`, as does a cleanup calling `then.abort()` when the instance is destroyed. `then.stop()` after `then.abort()` no longer turns the rejection into a `Steps.Stopped`, and a second `stop()` or `abort()` no longer replaces the first one's reason.

- [#1083](https://github.com/gabeklein/expressive/pull/1083) [`3a1103f`](https://github.com/gabeklein/expressive/commit/3a1103f42cb07a563b02252333cf44af3e4a19ba) Fix undoing a step discarding what a parallel step wrote to the same plain field. A caught branch, a failing step or a lost race now takes back its own writes only, and a sibling undone later no longer brings back a value already taken back. A lost race also takes back its changes to a `has` or `map` the winner changed since.

  A field an `abort`, `reset` or `close` handler wrote now keeps that value through any later undo, including `then.restore()` and the undo of a step whose `close` already ran.

- Updated dependencies [[`6665fc1`](https://github.com/gabeklein/expressive/commit/6665fc1dec72399307bb525b2c41c1b666ff4ce6), [`f8b9eb3`](https://github.com/gabeklein/expressive/commit/f8b9eb32226a0856019abe36bf3c94d786dada11), [`cae7507`](https://github.com/gabeklein/expressive/commit/cae7507e5410c660a7ec0ba62dd6ce59931055d1), [`63d315a`](https://github.com/gabeklein/expressive/commit/63d315ab70fe86b34717971b260a8c8ff8aa7277), [`aaef3bf`](https://github.com/gabeklein/expressive/commit/aaef3bf2c181af5bae71f63f8f61395c0b1a5bab), [`837b025`](https://github.com/gabeklein/expressive/commit/837b025ca9ce97867666f9f40ccf87a994a95588), [`a5ece0e`](https://github.com/gabeklein/expressive/commit/a5ece0e1c062fc30384043c2337b301e860e6a1c), [`f443126`](https://github.com/gabeklein/expressive/commit/f443126571924f204fe1d67d8097108ca16317a7), [`865511f`](https://github.com/gabeklein/expressive/commit/865511ff006e7a43523e426d581fa6f3f937ee8b), [`755e2cf`](https://github.com/gabeklein/expressive/commit/755e2cf04bee57faa6b2537278b4bf2c603080cf), [`efb0475`](https://github.com/gabeklein/expressive/commit/efb047574cfdb32d51c37f6ddbd6547937e27f33), [`a74392e`](https://github.com/gabeklein/expressive/commit/a74392e213ac7e3bde184ad5f7d86bc0130b6aed)]:
  - @expressive/mvc@0.102.0

## 0.1.10

### Patch Changes

- Updated dependencies [[`e65dee8`](https://github.com/gabeklein/expressive/commit/e65dee88b09694731d2a90cb3e0944005894b52d), [`1f7477a`](https://github.com/gabeklein/expressive/commit/1f7477a085f2f2db694b7bb7779ca2a9aeacc068), [`77c4814`](https://github.com/gabeklein/expressive/commit/77c481450ac1ee9f7964552b8dea2f61d1eeb7d4)]:
  - @expressive/mvc@0.101.0

## 0.1.9

### Patch Changes

- Updated dependencies [[`510fe30`](https://github.com/gabeklein/expressive/commit/510fe305f29415cc0ede8ab78852f8660f11ba2d)]:
  - @expressive/mvc@0.100.0

## 0.1.8

### Patch Changes

- Updated dependencies [[`e947b02`](https://github.com/gabeklein/expressive/commit/e947b022bb5f2155967263ccc1a96118bb76bbb5), [`7f5357b`](https://github.com/gabeklein/expressive/commit/7f5357be5e398e14c31df40604e1b1fdd4ff2e36), [`10138a9`](https://github.com/gabeklein/expressive/commit/10138a9081376ff1ffe09d1b80b74323cc92c0ea), [`bc06d57`](https://github.com/gabeklein/expressive/commit/bc06d5716887df2f2a2f0a5a101d16e8aaa51fa3), [`acedc87`](https://github.com/gabeklein/expressive/commit/acedc87b985dca9c4571e9de75840eef2051d62b), [`ee29a80`](https://github.com/gabeklein/expressive/commit/ee29a8044c2bfe03b17e55ce5d53aab491cf1900), [`e3ec763`](https://github.com/gabeklein/expressive/commit/e3ec7633195b84715596d54a659ff5bfc70dd31f), [`dcbc5fe`](https://github.com/gabeklein/expressive/commit/dcbc5fe5fea1461540ac2d948731780584bde88c)]:
  - @expressive/mvc@0.99.0

## 0.1.7

### Patch Changes

- Updated dependencies [[`03df04e`](https://github.com/gabeklein/expressive/commit/03df04efb4944132d9dbd94c321ed0adfa07e65a), [`0e07bda`](https://github.com/gabeklein/expressive/commit/0e07bda082b1a125d996236d501a202e880130f5), [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f), [`bd33e34`](https://github.com/gabeklein/expressive/commit/bd33e34af218dee798dcbca862b1ee8f21754393), [`54b60e9`](https://github.com/gabeklein/expressive/commit/54b60e923a827e31b34f88013f0ce05280a2314f), [`1afeb40`](https://github.com/gabeklein/expressive/commit/1afeb40298921c57a3990a31e6ebdae5630fc152), [`3600c49`](https://github.com/gabeklein/expressive/commit/3600c493cffab48675bc6dbb4d47070a261e9942)]:
  - @expressive/mvc@0.98.0

## 0.1.6

### Patch Changes

- Updated dependencies [[`340759c`](https://github.com/gabeklein/expressive/commit/340759c8fa3a4b2b6b759e9082f8a731ee338ac2)]:
  - @expressive/mvc@0.97.0

## 0.1.5

### Patch Changes

- Updated dependencies [[`cf2e10b`](https://github.com/gabeklein/expressive/commit/cf2e10bb021364721007bf1102c76a53e8c67f25), [`0360067`](https://github.com/gabeklein/expressive/commit/0360067d50ff09d1cd72efdd5b3ee456151bfdd3), [`6711fd8`](https://github.com/gabeklein/expressive/commit/6711fd88de99b43fbb273fa0c78ebf6c6da7b414)]:
  - @expressive/mvc@0.96.0

## 0.1.4

### Patch Changes

- [#753](https://github.com/gabeklein/expressive/pull/753) [`41f396c`](https://github.com/gabeklein/expressive/commit/41f396cc58ff6dc0ea3f444d3a2455c8c588cbc5) `then.commit()` releases the undo state of the steps it descends from, so a long run that commits periodically no longer holds every replaced field value until it ends. Those steps now stay applied even once a caught failure has unwound past the commit.

- [#752](https://github.com/gabeklein/expressive/pull/752) [`5ee327e`](https://github.com/gabeklein/expressive/commit/5ee327ed1d1e3839f9f62c3bc20060025b70a47b) A long run holds a fraction of the memory it did and runs faster: a settled step is released while the run continues, keeping only what an unwind needs - a step registering a function handler is kept until the run ends, for the handler. A handler still running when the run ends has its signal aborted. Calling `.catch()` on a step's token after the step which called it settled now throws.
- Updated dependencies [[`b968a6d`](https://github.com/gabeklein/expressive/commit/b968a6d4eac9a3f2b4de09f77ca13941b9ac8294), [`829ff1c`](https://github.com/gabeklein/expressive/commit/829ff1ca06cab12636cd64c25f11805e67f09b4e)]:
  - @expressive/mvc@0.95.0

## 0.1.3

### Patch Changes

- [#718](https://github.com/gabeklein/expressive/pull/718) [`a8c7b7b`](https://github.com/gabeklein/expressive/commit/a8c7b7b82c168b668093ede9e0e19dc5b0cfacb2) A run's cost grows linearly with its steps - wide groups and long chains (a step scheduling the next) no longer slow quadratically as they grow.

## 0.1.2

### Patch Changes

- [#679](https://github.com/gabeklein/expressive/pull/679) [`ea0f0c6`](https://github.com/gabeklein/expressive/commit/ea0f0c63ea5d1a689084a6bc170f47087b0c05f0) Agents read each package's skill straight from `node_modules/@expressive/<pkg>/skills/`, so linking skills in with `skills experimental_sync` is no longer needed. Point an agent at them with a line in `AGENTS.md`, or `npx skills add gabeklein/expressive` for a small skill that says where they are. Skills now name each other in plain text (`expressive-mvc/component.md#props`) instead of linking a side-by-side install, and `@expressive/dev` drops its `skills` field.
- Updated dependencies [[`ea0f0c6`](https://github.com/gabeklein/expressive/commit/ea0f0c63ea5d1a689084a6bc170f47087b0c05f0)]:
  - @expressive/mvc@0.94.3

## 0.1.1

### Patch Changes

- [#651](https://github.com/gabeklein/expressive/pull/651) [`173a60c`](https://github.com/gabeklein/expressive/commit/173a60ce8245f509da4a1735c4788472dea5462e) Ship each package's agent skill in the package, at `skills/expressive-<pkg>/SKILL.md`, so the docs an agent reads match the installed version. `npx skills experimental_sync` links them into `.claude/skills/` and `.agents/skills/`; `expressive-mvc` holds the core, and each package's skill links its siblings as installed side by side. On expressive.dev the skills move to `/llm/expressive-<pkg>/`, with the old `/llm/` paths redirecting.

- [#672](https://github.com/gabeklein/expressive/pull/672) [`f0e6e70`](https://github.com/gabeklein/expressive/commit/f0e6e7033237aef547d4088e69df1ced13e6880b) Skill corrections: inspect's `caught` kinds and `site`, rpc's `Redirect` status, router's guard rejection and `Redirect` timing, dom's status, dev's hand-written Vite config needing `inspect()`, and steps linking the mvc skill.

- [#652](https://github.com/gabeklein/expressive/pull/652) [`58effca`](https://github.com/gabeklein/expressive/commit/58effcac3f0f7cf54ee09aac549e41c2c0ff1e86) Hover docs: `Steps` shows its own doc again (it had attached to `Steps.Aborted`), and the controller, outcome handlers and hooks gain a summary line, contract and typechecked examples. The skill now points at them for per-member detail.
- Updated dependencies [[`5fec34c`](https://github.com/gabeklein/expressive/commit/5fec34c05a268718f4dec2bdafd13de22264821c), [`11e3c48`](https://github.com/gabeklein/expressive/commit/11e3c48fbb1f27e80128a5209c5ad2ff099ddd64), [`173a60c`](https://github.com/gabeklein/expressive/commit/173a60ce8245f509da4a1735c4788472dea5462e)]:
  - @expressive/mvc@0.94.2

## 0.1.0

### Minor Changes

- [#640](https://github.com/gabeklein/expressive-mvc/pull/640) [`e845c2e`](https://github.com/gabeklein/expressive-mvc/commit/e845c2e2428f5c6fa63c36fe6604b848e0249850) First release. `class X extends Steps` makes a Model runnable: every method is a step, a step schedules the next by calling it, and fields carry data between them. `run(...args)` is the entry - it schedules, `await this` waits for the run, and its return is the typed result of `x.run()` and `await x`. Steps compose into sequences, parallel groups, mapped groups, durations (`this.then({ min: 1 })`) and waits answered from outside or by a racing step - losing racers are unwound; each step is atomic and registers handlers for its subtree's outcomes - `this.then.on({ reset, catch, abort, close })` - `abort` when a subtree ended without completing (given the error of a failure, nothing for a cancellation), `close` a finally - runs reject with `Steps.Aborted` or `Steps.Stopped` - so a failure unwinds what committed, a step can recover what it scheduled, and a step owning a resource settles it on any ending. `.catch(handler)` recovers a branch, and a handler in `then.on` may be a step method too - a step method is recorded, given the error or reason, a function stays process-local, and `this.then.retry()` replays the failed step or group with its args; `this.then.only(max, key?)` is a gate for concurrency, `this.then.commit()` marks a point of no return, `this.then.stop()` halts and `this.then.abort()` halts and unwinds. Runs repeat and queue; status, queue and waits are reactive on `this.then`. In-process only - no durable persistence yet.
