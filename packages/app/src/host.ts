import { ContentView, LayoutBase, View, unsetValue } from '@nativescript/core';
import { PORTAL, flatten, inserted, isVNode, render as renderWith, vnode } from '@expressive/jsx';
import type { Claim, Container, Fiber, Host, RenderNode, Styles, StyleTarget } from '@expressive/jsx';

import { NativeNode, element, fragment, marker, text } from './nodes';
import { create } from './tags';

const RESERVED = ['children', 'className', 'key', 'ref', 'style'];
const TARGET = {} as StyleTarget;
const listeners = new WeakMap<View, Map<string, (data: any) => void>>();
const refs = new WeakMap<Fiber, unknown>();

const PLAIN = /^\.[\w-]+\{/;

const noop = () => {};

const sink: Styles = {
  open: noop,
  root: noop,
  live: () => true,
  insert(rule) {
    if (!__DEV__ || PLAIN.test(rule)) return;

    const selector = rule.slice(0, rule.lastIndexOf('{', rule.indexOf('}')));

    console.warn(`Style rule "${selector}" has a condition native views can't apply - dropped.`);
  },
  serialize: (declarations) => encodeURIComponent(JSON.stringify(declarations))
};

const native: Host = {
  target: () => TARGET,
  styles: () => sink,
  text: (_, value) => text(value) as never,
  marker: (_, kind) => marker(kind) as never,
  fragment: () => fragment() as never,
  mount: (fiber, value, parent, before) => parent.insertBefore(element(create(value.type as string)) as never, before),
  patch(fiber, value, previous) {
    const view = viewOf(fiber);
    const last = fiber.props!;
    const next = value.props as Record<string, any>;

    for (const key of Object.keys({ ...last, ...next })) {
      if (key[0] == '_' || RESERVED.includes(key) || last[key] === next[key]) continue;
      prop(view, key, next[key]);
    }

    style(view, previous, fiber.claimed!);

    if (last.ref !== next.ref) {
      const { ref } = next;

      applyRef(last.ref, null);
      refs.set(fiber, ref);
      inserted(fiber, () => refs.get(fiber) === ref && applyRef(ref, view));
    }
  },
  unmount(fiber) {
    const view = viewOf(fiber);

    applyRef(fiber.props!.ref, null);
    for (const [name, listener] of listeners.get(view) || []) view.off(name, listener);
    listeners.delete(view);
  },
  hoist(value) {
    if (!isVNode(value) || value.type !== PORTAL || !(value.props.into instanceof View)) return value;

    return vnode(PORTAL, { ...value.props, into: element(value.props.into) }, value.key);
  },
  locate() {
    throw new Error('Portal targets must be views on a native host.');
  }
};

function viewOf(fiber: Fiber) {
  return (fiber.start as unknown as NativeNode).view!;
}

function prop(view: View, key: string, next: unknown) {
  if (!/^on[A-Z]/.test(key)) {
    (view as any)[key] = next ?? unsetValue;
    return;
  }

  const name = key[2].toLowerCase() + key.slice(3);
  let map = listeners.get(view);

  if (!map) listeners.set(view, (map = new Map()));

  const current = map.get(name);

  if (current) view.off(name, current);
  if (typeof next != 'function') return void map.delete(name);

  const listener = (data: any) => (next as (data: any) => void)(data);

  map.set(name, listener);
  view.on(name, listener);
}

function style(view: View, previous: Claim | undefined, next: Claim) {
  const before = previous ? flatten(previous) : {};
  const after = flatten(next);

  if ((previous?.className || '') !== next.className) view.className = next.className;

  for (const key of Object.keys(before))
    if (!(key in after)) (view.style as any)[key] = unsetValue;

  for (const [key, value] of Object.entries(after))
    if (before[key] !== value) (view.style as any)[key] = value ?? unsetValue;
}

function applyRef(ref: unknown, value: View | null) {
  if (typeof ref == 'function') ref(value);
  else if (ref && typeof ref == 'object' && 'current' in ref) (ref as { current: View | null }).current = value;
}

/**
 * Render `node` into a NativeScript layout or `ContentView`, returning an idempotent unmount.
 *
 * Replaces any root rendered into the same view before. A layout keeps views it already holds, ahead of rendered ones; a `ContentView`'s content is replaced.
 */
function render(node: RenderNode, container: LayoutBase | ContentView): () => void {
  return renderWith(node, element(container) as unknown as Container, native);
}

export { render };
