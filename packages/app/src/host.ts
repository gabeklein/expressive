import { ContentView, LayoutBase, View, unsetValue } from '@nativescript/core';
import { PORTAL, flatten, inserted, isVNode, render as renderWith, vnode } from '@expressive/jsx';
import type { Claim, Container, Fiber, Host, RenderNode, Styles, StyleTarget } from '@expressive/jsx';

import { NativeNode, element, fragment, hold, marker, release, text } from './nodes';
import { VIEW } from './native-view';
import { bodyOf, create, EVENTS, fit, refit, specOf } from './tags';

const RESERVED = ['children', 'className', 'key', 'ref', 'style'];
const TARGET = {} as StyleTarget;
const PARSED = ['rows', 'columns'];
const listeners = new WeakMap<View, Map<string, { handler: Function; listener: (data: any) => void }>>();
const refs = new WeakMap<Fiber, unknown>();

/** Style of a `scroll` that its content takes. */
const CONTENT = /^(padding|gap$|rowGap$|columnGap$|align(Items|Content)$|justifyContent$|flexWrap$)/;
const EDGE: Record<string, string> = { start: 'flex-start', end: 'flex-end' };
const DOWN: Record<string, string> = { start: 'top', center: 'middle', end: 'bottom', stretch: 'stretch' };
const ACROSS: Record<string, string> = { start: 'left', center: 'center', end: 'right', stretch: 'stretch' };
const LINES = /\b(solid|dashed|dotted|double|none)\b/;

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
  mount: (fiber, value, parent, before) => parent.insertBefore(hold(element(build(value.type as string, value.props))) as never, before),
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
  settle: (fiber) => release(fiber.start as unknown as NativeNode),
  unmount: (fiber) => applyRef(fiber.props!.ref, null),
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

function build(type: string, props: Record<PropertyKey, any>) {
  return type == 'native' ? new (props[VIEW] as new () => View)() : create(type, props);
}

let quiet = false;

function prop(view: View, key: string, next: unknown) {
  const spec = specOf(view);

  if (!spec) {
    if (/^on[A-Z]/.test(key)) listen(view, key[2].toLowerCase() + key.slice(3), next, (data) => [data]);
    else (view as any)[key] = next ?? (PARSED.includes(key) ? '' : unsetValue);
    return;
  }

  const event = spec.events?.[key];

  if (event) listen(view, event[0], next, () => !quiet && [event[1](view)]);
  else if (EVENTS[key]) listen(view, EVENTS[key], next, ({ state }) => !(state > 1) && []);
  else if (key == 'label') {
    view.accessible = next != null || (unsetValue as never);
    view.accessibilityLabel = (next ?? unsetValue) as string;
  } else if (spec.props?.[key]) {
    quiet = true;

    try {
      spec.props[key](view, next);
    } finally {
      quiet = false;
    }
  } else if (__DEV__) console.warn(`"${key}" is not a prop of this tag - dropped.`);
}

/** Calls `next` with what `read` makes of each event, unless that is false. */
function listen(view: View, name: string, next: unknown, read: (data: any) => unknown[] | false) {
  let map = listeners.get(view);

  if (!map) listeners.set(view, (map = new Map()));

  const current = map.get(name);

  if (typeof next != 'function') {
    if (current) view.off(name, current.listener);
    map.delete(name);
  } else if (current) current.handler = next;
  else {
    const entry = {
      handler: next,
      listener(data: any) {
        const args = read(data);

        if (args) entry.handler(...args);
      }
    };

    map.set(name, entry);
    view.on(name, entry.listener);
  }
}

function style(view: View, previous: Claim | undefined, next: Claim) {
  const before = previous ? translate(flatten(previous)) : {};
  const after = translate(flatten(next));

  if ((previous?.className || '') !== next.className) view.className = next.className;

  for (const key of Object.keys(before))
    if (!(key in after)) assign(view, key, undefined);

  for (const [key, value] of Object.entries(after))
    if (before[key] !== value) assign(view, key, value);

  if (before.flexDirection !== after.flexDirection && view instanceof LayoutBase) refit(view);

  fit(view, (after.flexShrink ?? after.flex) != null);
}

/** CSS as NativeScript spells it. A `px` is a point, where NativeScript's own is a pixel of the screen. */
function translate(declarations: Record<string, unknown>) {
  const out: Record<string, unknown> = {};

  for (const [key, given] of Object.entries(declarations)) {
    const value = typeof given == 'string' ? given.replace(/url\([^)]*\)|(\d)px\b/g, (found, digit) => digit ?? found) : given;
    const edge = EDGE[value as string] ?? value;

    const placed = String(value).replace('flex-', '');

    if (key == 'justifySelf') out.horizontalAlignment = ACROSS[placed];
    else if (key == 'textAlign') out.textAlignment = value;
    else if (key == 'alignSelf') {
      out.alignSelf = edge;
      out.verticalAlignment = DOWN[placed];
    } else if (key == 'border' && typeof value == 'string') {
      const [width = '0', ...color] = value.replace(LINES, '').split(' ').filter(Boolean);

      out.borderWidth = width;
      out.borderColor = color.join(' ') || undefined;
    } else out[key] = /^(align|justify)/.test(key) ? edge : value;
  }

  return out;
}

function assign(view: View, key: string, value: unknown) {
  const style = (CONTENT.test(key) ? bodyOf(view) : view).style as any;
  const initial = specOf(view)?.style?.[key] ?? unsetValue;
  const variable = typeof value == 'string' && value.includes('var(');

  if (!(key in style)) {
    if (__DEV__) console.warn(`Style "${key}" is not one native views have - dropped.`);
    return;
  }

  if (!variable)
    try {
      return void (style[key] = value ?? initial);
    } catch {}

  style[key] = initial;
  if (__DEV__) console.warn(`Style "${key}: ${value}" is not a value native views accept - dropped.`);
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
