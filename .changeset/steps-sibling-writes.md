---
"@expressive/steps": patch
---

Fix undoing a step discarding what a parallel step wrote to the same plain field. A caught branch, a failing step or a lost race now takes back its own writes only, and a sibling undone later no longer brings back a value already taken back. A lost race also takes back its changes to a `has` or `map` the winner changed since.

A field an `abort`, `reset` or `close` handler wrote now keeps that value through any later undo, including `then.restore()` and the undo of a step whose `close` already ran.
