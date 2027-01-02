import { Component, type Context } from '@expressive/mvc';
import { options, type VNode } from 'preact';
import { Suspense } from 'preact/compat';

interface Node extends Omit<VNode, 'type'> {
  type: unknown;
  __?: Node | null;
  __k?: (Node | null)[] | null;
  __c?: { __d?: boolean } | null;
}

const gone = new WeakSet<object>();
const waiting = new WeakMap<object, Set<() => void>>();

/** Watch for unmounts, which Preact does not report for a Component below a suspended boundary. */
export function trackUnmount() {
  const { unmount } = options;

  options.unmount = (vnode: Node) => {
    const self = vnode.__c;

    if (self) {
      gone.add(self);
      waiting.get(self)?.forEach((remove) => remove());
    }

    unmount?.(vnode);
  };
}

const vnode = (on: Component) => (on as { __v?: Node }).__v;

/** Where removal of `on` will be reported - itself, and each Suspense above it. */
function owners(on: Component) {
  const found: object[] = [on];

  for (let node = vnode(on); node; node = node.__!)
    if (node.type === Suspense) found.push(node.__c!);

  return found;
}

/**
 * Preact cleans up hooks as a boundary suspends, but keeps the instance to show again.
 * Its context is kept too, until the instance or a boundary above really unmounts.
 */
export function dedupe(on: Component, context: Context) {
  let held: object[] = [];

  function commit() {
    for (const owner of held) waiting.get(owner)!.delete(remove);

    held = [];
  }

  function remove() {
    commit();

    const above = owners(on);

    if (above.length < 2 || above.some((owner) => gone.has(owner))) {
      context.pop();
      return;
    }

    for (const owner of (held = above)) {
      if (!waiting.has(owner)) waiting.set(owner, new Set());
      waiting.get(owner)!.add(remove);
    }

    // A render still queued would run hidden content, such as a page whose guard has not decided.
    vnode(on)!.__k![0]!.__c!.__d = false;
  }

  return { commit, remove };
}
