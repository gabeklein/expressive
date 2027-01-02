---
name: expressive-steps
description: Multi-step processes as Expressive Models (@expressive/steps) - class X extends Steps, every method a step, atomic steps that unwind on failure, waits answered from outside, retries, concurrency gates, durations, racers, reactive status. Use when writing, reviewing or testing a Steps class or modelling a workflow, wizard, saga, job or agent loop with @expressive/steps.
---

# Steps

`@expressive/steps` - multi-step processes as Models. `class X extends Steps`: every method is a step, a step schedules the next by calling it, fields carry data between steps. Each step is atomic and registers its own reset; a failure unwinds what committed. Runs repeat, queue, and park on waits answered from outside; status, queue and open waits are reactive. `0.1`, in-process only - nothing persists across a restart.

Not every sequence is one: a page switching between screens needs only fields, and writes that commit together a database transaction. Steps is for several effects to retry, wait on or undo.

```bash
npm install @expressive/steps @expressive/mvc
```

Per-member contract - signatures, defaults, edge cases, examples - is JSDoc on hover, or `node_modules/@expressive/steps/dist/index.d.ts`. This skill covers how the pieces compose. Runnable source: [`checkout`](https://expressive.dev/examples/steps/checkout). A Steps class is a `Model` - fields, `has`, `map`, `set`, `get` and `this.is` are `expressive-mvc`'s.

## Shape

```ts
import { Steps } from '@expressive/steps';

class SubmitOrder extends Steps {
  cart!: Cart;
  charge?: Charge = undefined;
  tracking = '';

  async run() {
    this.reserve();                    // schedule

    await this;                        // the run, to the end

    return { orderId: this.charge!.id, tracking: this.tracking };
  }

  protected async reserve() {
    const hold = await inventory.hold(this.cart.items);   // the step's work

    this.then.on({ reset: () => inventory.release(hold) });                 // right after the effect - runs only when taken back
    this.pay().catch(this.noCourier);                     // then hand off
  }

  protected async noCourier(error: unknown) {             // pay's branch failed and was unwound
    if (!(error instanceof NoCourier)) throw error;
    this.backorder();
  }

  protected async pay() {
    this.charge = await stripe.charge(this.cart.total);
    this.then.on({ reset: () => stripe.refund(this.charge!.id) });

    this.then(this.ship(this.charge.id), this.receipt(this.charge.receiptUrl));
  }

  protected async ship(chargeId: string) {
    const booking = await courier.book(this.cart, chargeId);

    if (!booking) throw new NoCourier();
    this.tracking = booking.id;
  }

  protected async receipt(url: string) {
    await mail.send(this.cart.email, url);
  }

  protected async backorder() {
    await mail.send(this.cart.email, backorderUrl(this.cart));
  }
}

const order = SubmitOrder.new({ cart });
const { orderId } = await order;       // runs run(), typed by its return
order.then.status;                     // reactive
```

Inputs are fields (`X.new({ cart })`) or `run`'s arguments. Nothing starts on its own - to run on creation, `new() { this.run(); }`, mvc's setup hook. Fields persist across runs.

## `run` - the entry

- The only step callable from outside: `x.run(args)` starts a run and returns its Promise. While a run is active it queues one, FIFO (`then.queue`); each call settles with its own run.
- `await x` on an idle instance calls `run()` with no arguments - rejects if `run` declares parameters (`run.length`; give an optional one a default). Otherwise it joins: settles with the last queued run.
- A Steps is thenable: `result = set(() => new Flow())` awaits it like `await x` - the flow runs owned by the instance, the field holds the run's result, and the flow is destroyed once it settles. To keep the flow itself, `flow = new Flow()`.
- Must be `async` (a sync `run` is a type error).
- `await this` inside `run` is its settle point. Before it: field writes and step calls only - awaiting anything else fails the run (`run awaited work before its plan…`). After it, the tail: read fields, return the result or throw. Step calls there throw; writes are unmanaged.
- The run settles with what `run` returns or throws - that types `x.run()` and `await x`. `then.status`/`then.error` record what the plan did, so a tail catching a failure resolves the run while status stays `failed`.
- Without `await this`, `run` settles at once - result `void` (chained style).
- `return await this` is a TS circularity (TS7023) - return from fields.
- Cleanup on every outcome - done, failed, stopped - is `try`/`catch`/`finally` around `await this`. A run failing before `await this`, or without it, has no tail; that cleanup belongs in a step's reset.
- `run` is entry only - inside a step `this.run()` throws; a loop is a step scheduling itself.

## A step body is a plan

- Calling a step inside a step does not run it: it returns an inert token (not awaitable - `await this.a()` does nothing), scheduled after the caller settles cleanly. A caller that throws schedules nothing.
- Tokens run in issue order, depth-first: each with everything it schedules, before the next sibling.
- Inputs and shared state are ordinary fields. `_` fields are unmanaged - not restored, not observable, not in `wrote`, not checkpointed by a future durable host: only for process-local values like a cache or a handle.
- Step arguments are journaled: pass only need-to-know handoffs - what differs between calls, or a value one step found and hands the next. State shared across steps or read from outside is a field. Secrets are neither - pass a reference and resolve it in the step that uses it (`const token = await vault.get(cardRef)`).
- **The first call ends the step's work.** After its first token a step may only issue tokens and return. A write after it fails the run; settling more than a few microtasks after the last token fails it too. A sync side effect after scheduling is invisible to the guard - side effects are steps.
- Loops are plain loops, or a step scheduling itself.
- A step reading a pending value - an unset `set<T>()`, an async factory - waits for it, then runs again from the top: its `reset`s run, its writes are restored, no retry counts. A rejection is the step's failure; so is the wait itself past `commit()`.

`this.then` inside a step, by argument:

| call | meaning |
| --- | --- |
| `this.then(this.a(x), this.b(y))` | parallel group - members run concurrently, the group completes when all have |
| `this.then(items, this.step)` / `(items, (item) => this.step(item))` | mapped group |
| `this.then(this.allow, this.deny, this.timeout(x)?)` | wait - parks until one of those steps is called; called steps race it |
| `this.then({ min: 1 })` | duration - parks for `ms`/`sec`/`min`/`hr`/`day`, summed |
| `this.then.only(2)` / `.only(1, lock)` | gate - only so many at once |
| `this.then.end()` | end the run here - pending discarded; takes no value |
| `this.then.on({ reset: () => release(hold) })` | handlers for this step's subtree - `reset`, `catch`, `abort`, `close` |
| `this.then.commit()` | point of no return |
| `this.then.signal` | this step's `AbortSignal` - pass it to the call it awaits |

A plain function fails the run - work is a step. Every token takes `.catch(handler?)`, called in the step that issued it - later it throws.

## Outcomes - `then.on`

A step returns nothing - a value fails the run. `this.then.on({ … })` registers handlers for the step and everything it schedules (its subtree) - right after the effect, usually just above scheduling. A handler is an arrow, writing through the step's `this` - one line an expression, more an async arrow with `await`.

```ts
this.then.on({
  reset: () => stripe.refund(chargeId),      // the step is taken back - reset its effect; not on stop()
  catch: (error) => {                        // a failure below - return recovers, throw passes on
    if (!(error instanceof Busy)) throw error;
    this.later();
  },
  abort: async (error) => {                  // ended without completing - the error, or none if cancelled
    if (!error) await Image.delete(this.name);
  },
  close: () => this.preview.close()          // a finally over the subtree
});
```

- Deepest step first, newest first; on one step `catch` → `abort` → `reset` → `close`. `abort` skips a clean end, a recovered failure and `then.end()`; it reaches a subtree still unfinished - a step that completed earlier and is taken back gets `reset` only.
- `catch` returning recovers at its step: the failed part of the subtree unwinds, the step's effects stay, its `reset` does not run; steps it schedules replace the rest. It covers from registration on, the rest of the step's own body included; one per step, before a `.catch` on the step's call.
- Every step is atomic: one that throws or is aborted has its own writes restored, fields and `has`/`map` changes alike.
- Unwind order: failure → handlers newest first back to the nearest catch holding it → that catch's handler → no catch, the run fails. Then the fields of every step taken back are restored, a parallel sibling's writes staying; `run`'s never are.
- Registered before its step fails, handlers run for that failure too and see the step's partial writes. They run before fields are restored; keys they write are kept. `run` registers none - clean up in its tail.
- Durable runs (future): a handler whose external effect must survive a restart is a step: a method uncalled - `{ catch: this.fallback, abort: this.settle }`, run with the error as its only argument (recorded as `{ name, message, cause }`; a cancellation, `reset` and `close` get none) - or one called for it, `{ reset: this.release(hold) }`, an array a group, with args recorded. Claimed, not scheduled; reaching `before`/`after`. `end`, gates and waits throw in handlers.
- `this.then.commit()` - the step's failure is not caught and the unwind stops at it (`halted`): what came before stands - e.g. a transcript the run is building. A run holds each step's prior values until a step it leads to commits - commit periodically in a long run. Steps released so stay applied, even if a caught failure unwinds past the commit.
- `has`/`map` changes are undone per step, by identity - a parallel sibling's stay. A factory map restores exactly only keys the step added.
- Removing a pool member or destroying a map value the step did not add is irreversible - the unwind stops there and warns - unless the step registers a `reset`.
- Whole-run undo is `abort()`; partial is a [catch](#catch-and-retry).
- Plain arrays/objects mutated in place are invisible - assign, or use `has`/`map`.

## Waits

```ts
protected async tool(call: ToolCall) {
  let allowed = this.mode === 'yolo';

  if (allowed) this.exec(call);
  else this.then(this.allow, this.deny, this.timeout(call));
}

protected async timeout(call: ToolCall) {   // a racer - starts with the wait
  this.then({ min: 1 });
  this.deny(call);                          // answers the wait it races
}

async allow(call: ToolCall) { this.exec(call); }
async deny(call: ToolCall) { this.messages.push(denied(call)); }
```

- Status `waiting`; `then.waiting` lists `{ id, step, args, answers, until? }`, reactive - durations included.
- Answering steps are public and read `undefined` from outside unless an open wait accepts them - the read tracks, so a view shows a button only while it applies: `agent.allow && <button onClick={() => agent.allow(call)} />`. The type stays non-optional: a bare `if (agent.allow)` trips TS2774.
- An outside call answers the wait whose opening step's first argument `===` its own, else the oldest. Its Promise resolves when that answer's subtree is done.
- A step called beside the answers is a racer: claimed, started when the plan reaches the wait. Inside it, a call to an answer answers that wait. The first answer closes the wait; the racer that answered keeps all it did. The rest lose and unwind once steps in flight settle; effects without a reset stay. One settling without answering leaves the wait open (a nudge); one throwing fails the run, or the wait's `.catch`.
- Nothing is buffered: an outside call no wait accepts throws. A call a settled step left behind, in a timer, answers that step's own wait first, and throws once its run has ended.

## Catch and retry

```ts
this.scan(site).catch((error) => {
  if (this.then.retried >= 3) throw error;
  this.then.retry();                                      // replay scan(site), args recorded
});

protected async scan(site: string) {                     // backoff lives in the retried step
  if (this.then.retried) this.then({ sec: this.then.retried });
  this.fetch(site);
}
```

- A failure in the token's branch (it and its subtree): failing step restored, rest of the branch discarded, the branch's resets run - then the handler runs in its place and the plan continues.
- Handlers replace the branch - retry, fall back, rethrow. `.catch()` skips.
  - `.catch((error) => { … })` - a function, the default: `Promise.catch` semantics, its step calls scheduled; process-local - dropped on restart, so there the run fails instead of recovering.
  - `.catch(this.noCourier)` - a step method, for a durable run whose recovery must survive a restart: runs given the error; recorded with it as `{ name, message, cause }` (an Error; anything else as thrown).
- The handler sees the branch's failed state; once its body returns, the branch's fields are restored except keys it wrote, then what it scheduled runs. `this.then.restore()` restores early.
- It recovers by scheduling, or throws to keep failing - an expected failure is a typed error (`throw new NoCourier()`) the handler checks, rethrowing the rest. A wait in a handler asks for another try; put it under a caught step to catch the next failure too.
- `this.then.retry()` replays what the catch is attached to; the handler holds the policy - past it, throw or fall back. Calling the step again instead is a new step, `then.retried` back at `0`.
- The nearest enclosing catch takes a failure; a handler's own goes to the one around it.
- An arrow's `this` is the step that issued it, so with two of its handlers in flight - parallel members each caught by a function with an `await` - writes go unmanaged and step calls throw. Use a step method there.
- Not caught: rule violations, past `commit()`/irreversible, a throw in a hook or `reset`, aborts, failures while stopping or ending.
- `catch` replaces a failed attempt; its resets have already run. To keep partial work, handle the error inside the step with `try`/`catch`.
- Choosing a catch form: a called step (`on({ catch })` only) - a fixed fallback, args known now, recorded, never sees the error, always recovers unless it fails; a step method - a fallback depending on the error, recorded; a function - judgement, may rethrow or `retry()`, process-local.

## Stop and end

`then.stop()` halts keeping what was done; `then.abort()` halts and unwinds - `commit`'s counterpart - even after `stop()`, while steps in flight settle; `then.end()` ends early, keeping everything. Contracts on each.

A failed run nobody awaited throws uncaught two microtasks later; a stopped or aborted one does not.

## Steering

A field written from outside reaches the next step to read it, unmanaged: `agent.mode = 'yolo'`. Input for a run in progress goes in a `has()` list its loop empties - `this.inbox.pop(0, this.inbox.size)` in a step; `run()` queues a whole run instead.

## Hooks

Only `before` and `after` are hooks - any other name is a step; `then`, `end`, `gate`, `wait` are reserved for plan tokens and throw. `after` gets each committed `Steps.Entry` - the Runner keeps no journal, so a log is `this.log.push(entry)`.

## Conventions

- Steps are `protected async`; `run` and answering steps public. `_`-prefixed methods are helpers, not steps - they run on the instance, unmanaged, and cannot schedule.
- **Coordination first.** A `Steps` class is the process's template. Each step awaits the one call doing its work, then schedules, groups, gates or catches what follows. Request building, stream handling, parsing, choosing between sources go in functions or in a Model the run owns, finds with `get()`, or reports to.
- Report fields (progress, a status line) are ordinary fields written in steps; the UI subscribes. A failed try restores them - that try did not happen. To keep a value across a failed try write it unmanaged (`this.is.progress = p`, a `_` helper, an owned Model), in a handler of `then.on` or a catch, or in `run`'s tail. UI text is derived from state, not stored.
- A class already extending another Model or a `Component` holds a `Steps` model as a field (`pull = new Pull()`), which reaches its owner with `get(Owner)` - writes to the owner are unmanaged.
- Effects on `then` wait for the instance to be ready (and a component's host to commit); runs do not.

## Testing

```ts
const order = SubmitOrder.new({ cart });

await expect(order.run()).resolves.toEqual({ orderId: 'ch_42', tracking: 'trk_1' });

vi.spyOn(courier, 'book').mockRejectedValueOnce(new Error('no courier'));
await expect(SubmitOrder.new({ cart }).run()).rejects.toThrow('no courier');
expect(stripe.refund).toHaveBeenCalledWith('ch_42');   // the unwind ran
```

Collect entries for assertions with an `after` hook on a test subclass.

Under bun's test runner, assert a rejection with `await job.run().catch((e) => e)`, not `expect(p).rejects` - bun inspects the promise without calling `.then`, so Steps reports it unawaited.
