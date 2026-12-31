import { Frame } from './frame';
import { Run } from './run';
import { chain, type Handler, type Kind, type Log, type Mode, release, type Restore, unissue, unlink, type Writes } from './shared';
import { Steps } from './steps';

interface Unwound {
  undone: Steps.Entry[];
  failed?: { cause: unknown };
}

async function fire(run: Run, on: Handler[] | undefined, kind: Kind, cause: unknown) {
  for (const handler of [...(on || [])].reverse())
    if (handler.kind == kind) await compensate(run, run.given(handler, cause), cause, kind == 'reset' || kind == 'close' || cause === undefined);
}

async function rewind(run: Run, id: string, cause: unknown): Promise<Restore> {
  const entry = run._entries.find((each) => each.id == id)!;
  const { writes, log } = run._held.get(id)!;

  run._reset.add(id);
  run._held.delete(id);

  try {
    await fire(run, run._on.get(id), 'reset', undefined);
    entry.unwound = true;
  } catch (thrown) {
    entry.unwound = 'failed';
    run.halt('failed', thrown);
  }

  let done = false;

  return (into, all) => {
    if (done) return;

    done = true;

    revert(run, [writes], all && into);

    for (const [key, undo] of [...log].reverse()) if (all || !into?._changed.has(key)) undo();
  };
}

async function recover(run: Run, item: Steps.Node, cause: unknown, mode: Mode, own = true): Promise<Restore> {
  const ids = run._entries.filter((entry) => !run._spent.has(entry.id) && (own || entry.id != item.id) && run.line(entry.id).includes(item.id));
  const unwound = await unwind(run, cause, mode, new Set(ids.map((entry) => entry.id)));
  let done = false;

  const restore: Restore = (into, all) => {
    if (done) return;

    done = true;
    refill(run, unwound, into, all);
  };

  if (unwound.failed) {
    const { cause: thrown } = unwound.failed;

    restore();

    if (mode == 'abort') chain(thrown, cause);

    run.halt('failed', thrown);
  }

  return restore;
}

function reset(run: Run, frame: Frame) {
  restore(run, frame);
  frame._armed++;

  Object.assign(frame, {
    _wrappers: new Map(),
    _log: [],
    _changed: new Set(),
    _items: [],
    _wrote: new Set(),
    _writes: new Map(),
    _on: [],
    _violation: undefined,
    _late: undefined
  });
}

async function unwind(run: Run, cause: unknown, mode: Mode, ids?: Set<string>): Promise<Unwound> {
  const { control, _entries: entries } = run;
  const pending = entries.filter((entry) => (ids ? ids.has(entry.id) : !run._spent.has(entry.id)));
  const undone: Steps.Entry[] = [];
  let halted = mode == 'stop';

  for (const entry of pending.reverse()) {
    const on = run._on.get(entry.id);
    const open = !run._finished.has(entry.id);
    const sealed = run._sealed.has(entry.id);

    if (ids && run._halted) break;
    if (entry.unwound == 'failed') break;

    if (!halted && (entry.irreversible || entry.committed)) {
      entry.halted = halted = true;

      if (entry.irreversible)
        console.warn(`${control._self} stopped unwinding at ${entry.id}: ${entry.irreversible.join(', ')} cannot be restored.`);
    }

    if (!on && 'error' in entry) continue;

    try {
      if (open) await fire(run, on, 'abort', mode == 'error' ? cause : undefined);
      if (!halted && !sealed && !run._reset.has(entry.id)) await fire(run, on, 'reset', undefined);

      run._finished.add(entry.id);

      if (open) await fire(run, on, 'close', undefined);
    } catch (thrown) {
      entry.unwound = 'failed';
      return { undone, failed: { cause: thrown } };
    }

    run._spent.add(entry.id);

    if (halted || sealed) continue;
    if (on?.some((handler) => handler.kind == 'reset') || (run._held.has(entry.id) && entry.wrote.length)) entry.unwound = true;

    undone.push(entry);
  }

  return { undone };
}

async function compensate(run: Run, item: Steps.Node, cause: unknown, bare?: boolean) {
  const fn = run._inline.get(item.id);

  if (!fn) return undo(run, [item]);

  const frame = new Frame(run, { id: item.id, key: item.key, args: item.args, _undo: true, _owner: run._owner.get(item.id) });

  run.frames.add(frame);

  try {
    await (bare ? fn() : fn(cause));
  } finally {
    run.frames.delete(frame);
    frame._abort.abort();
    unissue(frame._items);
    release(run._last, frame._writes);
  }

  await undo(run, frame._items);
}

async function undo(run: Run, items: Steps.Node[]): Promise<void> {
  for (const item of items)
    if (item.group) await Promise.all(item.group.map((member) => undo(run, [member])));
    else {
      const frame = (await run.invoke(item, undefined, true))!;

      release(run._last, frame._writes);

      await undo(run, frame._items);
    }
}

function refill(run: Run, { undone }: Unwound, into?: Frame, all?: boolean) {
  const held: Writes[] = [];
  const log: Log = [];

  for (const entry of undone) {
    const own = run._held.get(entry.id);

    if (!own) continue;

    held.push(own.writes);
    log.push(...[...own.log].reverse());
  }

  revert(run, held, all && into);

  for (const [key, undo] of log) if (all || !into?._changed.has(key)) undo();
}

function blame(run: Run, cause: unknown) {
  run._error = cause;
  run.control.error = cause;
}

function revert(run: Run, held: Writes[], over?: Frame | false) {
  const self = run.control._self as any;
  const prior = new Map<string, unknown>();

  const take = (writes: Writes, key: string) => {
    const write = writes.get(key);

    if (!write) return;
    if (!write.next) prior.set(key, write.prior);

    unlink(run._last, key, write);
    writes.delete(key);
  };

  for (const writes of held)
    for (const key of [...writes.keys()]) {
      if (over) take(over._writes, key);

      take(writes, key);
    }

  for (const [key, value] of prior) self[key] = value;
}

function restore(run: Run, { _writes, _log }: Frame) {
  revert(run, [_writes]);

  for (const [, undo] of [..._log].reverse()) undo();
}

export { blame, fire, recover, refill, reset, restore, rewind, unwind };
