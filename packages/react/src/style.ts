import { Component } from '@expressive/mvc';
import { Fragment, isValidElement, lazy, memo, useRef } from 'react';
import { jsx as _jsx, jsxs as _jsxs } from 'react/jsx-runtime';

import { PORTAL as JSX_PORTAL, authorAppearance, placeComponent, renderComponent, styleElement, styled } from '@expressive/jsx';
import type { Appearance, Declaration, Rendered as Tracked, Styles } from '@expressive/jsx';
import { SUBS } from './styling';

interface Rendered extends Tracked {
  kind: 'component' | 'function';
  type: object;
  props: Record<string, any>;
}

const MEMO = Symbol.for('react.memo');
const FORWARD = Symbol.for('react.forward_ref');
const LAZY = Symbol.for('react.lazy');
const PORTAL = Symbol.for('react.portal');
const CONTEXT = Symbol.for('react.context');
const PROVIDER = Symbol.for('react.provider');
const CONSUMER = Symbol.for('react.consumer');

const AUTHOR = Symbol('author');
const RECORDS = new WeakMap<object, Rendered>();
const EXOTIC = new WeakMap<object, object>();
const HOSTED = new WeakSet<object>();
const INCOMING = new WeakMap<object, Appearance | undefined>();
const WRAPPED = new WeakMap<object, Function>();
const WRAPPERS = new WeakSet<Function>();
const WROTE = new WeakSet<object>();
const ORIGINAL = new WeakMap<object, object>();
const SCOPES = new WeakMap<Function, WeakMap<object, Function>>();
const SCOPED = new WeakSet<Function>();
const FLAG = /^_[A-Za-z]/;
const PACKED = new WeakMap<object, unknown[]>();
const UNPACKED = new WeakMap<object, object>();

let author: Rendered | undefined;
let active = false;

function stamp<P>(props: P): P {
  active = true;
  props = extensible(props);

  if (author) (props as any)[AUTHOR] = author;
  else delete (props as any)[AUTHOR];

  if (author) {
    const { children } = props as any;

    WROTE.add(author);

    if (typeof children == 'function') (props as any).children = scope(children, author);
  }

  return props;
}

function scope(render: Function, fiber: Rendered) {
  if (SCOPED.has(render)) return render;

  let known = SCOPES.get(render);
  if (!known) SCOPES.set(render, (known = new WeakMap()));

  let output = known.get(fiber);

  if (!output) {
    output = function (this: unknown, ...args: unknown[]) {
      return authoring(fiber, () => render.apply(this, args));
    };
    known.set(fiber, output);
    SCOPED.add(output);
  }

  return output;
}

function mark<P>(props: P): P {
  props = extensible(props);
  (props as any)[AUTHOR] = author || null;
  if (author) WROTE.add(author);
  return props;
}

function extensible<P>(props: P): P {
  return Object.isExtensible(props) ? props : { ...props };
}

function wanted(type: unknown, props: object) {
  return active || styled(type) || INCOMING.get(props) !== undefined;
}

function original(type: unknown) {
  return ORIGINAL.get(type as object) || type;
}

function authorOf(value: any): Rendered | undefined {
  return value?.props?.[AUTHOR] || undefined;
}

function root(type: unknown): any {
  if (typeof type == 'function') return wrap(type);
  if (type && typeof type == 'object') return exotic(type as any);
  return type;
}

function exotic(type: any) {
  if (HOSTED.has(type)) return type;

  let hosted = EXOTIC.get(type);
  if (hosted) return hosted;

  switch (type.$$typeof) {
    case MEMO: {
      const inner = type.type;
      const equal = type.compare || shallow;
      hosted = memo(
        typeof inner == 'function' ? wrap(inner, type) : inner.$$typeof === FORWARD ? hostRender(type, inner.render) : root(inner),
        (a: object, b: object) => same(INCOMING.get(a), INCOMING.get(b)) && equal(a, b)
      );
      break;
    }
    case FORWARD:
      hosted = hostRender(type, type.render);
      break;
    case LAZY:
      hosted = lazy(() => ({
        then(resolve: (module: { default: any }) => void, reject: (error: unknown) => void) {
          const attempt = () => {
            try {
              resolve({ default: root(type._init(type._payload)) });
            } catch (thrown: any) {
              if (thrown && typeof thrown.then == 'function') thrown.then(attempt, reject);
              else reject(thrown);
            }
          };
          attempt();
        }
      }) as unknown as Promise<{ default: any }>);
      break;
    default:
      return type;
  }

  HOSTED.add(hosted!);
  EXOTIC.set(type, hosted!);
  ORIGINAL.set(hosted!, type);
  return hosted;
}

function kebab(key: string) {
  return key.startsWith('--') ? key : key.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`);
}

function serialize(declarations: Declaration) {
  return Object.keys(declarations)
    .filter((key) => declarations[key] != null && declarations[key] !== '')
    .map((key) => `${kebab(key)}: ${declarations[key]};`)
    .join(' ');
}

const RULES = new Map<string, string>();
const ORDER: string[] = [];
const DEPTHS = 4;
const ROOTS = new Map<object, string>();

const server: Styles = {
  open() {},
  live: () => true,
  insert(rule, index) {
    const selector = rule.slice(0, rule.lastIndexOf('{', rule.indexOf('}')));
    const name = [...selector.matchAll(/\.([A-Za-z_][\w-]*)/g)].pop()?.[1];
    RULES.set(name!, [RULES.get(name!), rule].filter(Boolean).join('\n'));
    ORDER.splice(index, 0, name!);
  },
  root: (key, css) => void ROOTS.set(key, css),
  serialize
};

let client: Styles | undefined;

function page(): Styles {
  if (client) return client;

  let element: HTMLStyleElement | undefined;
  const roots = new Map<object, HTMLStyleElement>();

  return client = {
    open() {
      const { head, body } = document;
      const groups = document.querySelectorAll('style[data-precedence^="expressive-"]');
      const last = groups[groups.length - 1];

      element?.remove();
      element = document.createElement('style');
      element.dataset.expressive = 'react';

      // renderToString leaves its groups in the container; follow them, outside the container React hydrates.
      if (last && !head.contains(last)) body.append(element);
      else head.append(element);
    },
    live: () => !!element?.sheet,
    insert: (rule, index) => void element!.sheet!.insertRule(rule, index),
    root(key, css) {
      let node = roots.get(key);

      if (!node?.isConnected) {
        node = document.createElement('style');
        node.dataset.expressive = 'root';
        document.head.append(node);
        roots.set(key, node);
      }

      if (node.textContent !== css) node.textContent = css;
    },
    serialize
  };
}

const onServer = () => typeof window == 'undefined';
let used: Set<string> | undefined;

function locate(into: any) {
  if (typeof into == 'string') {
    const found = document.querySelectorAll(into);

    if (found.length != 1) throw new Error(`Portal target "${into}" ${found.length ? 'is ambiguous' : 'was not found'}.`);

    return found[0];
  }

  if ([1, 9, 11].includes(into?.nodeType)) return into;

  throw new Error('Portal target is not an element or a fragment.');
}

function portal({ into, children }: Record<string, any>, key?: unknown) {
  if (onServer()) return null;

  return { $$typeof: PORTAL, key: key == null ? null : String(key), children, containerInfo: locate(into), implementation: null };
}

function portals<T extends (type: any, props: any, key?: any, ...rest: any[]) => any>(create: T): T {
  return ((type: unknown, props: any, key?: unknown, ...rest: unknown[]) => {
    if (type !== JSX_PORTAL) return create(type, props, key, ...rest);

    const { children } = props;

    return portal({ ...props, children: Array.isArray(children) ? create(Fragment, { children }, undefined, ...rest) : children }, key);
  }) as T;
}

function styles(): Styles {
  return onServer() ? server : page();
}

function depthOf(name: string) {
  const match = /-d(\d+)(?=-|$)/.exec(name);
  return Math.min(match ? Number(match[1]) : 0, DEPTHS - 1);
}

function tags() {
  const names = [...used!].filter((name) => RULES.has(name)).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));

  if (!names.length) return null;

  const output: unknown[] = [];

  for (let depth = 0; depth < DEPTHS; depth++)
    output.push(_jsx('style', { href: `ex-order-${depth}`, precedence: `expressive-${depth}`, children: '/**/' }, `order-${depth}`));

  for (const css of [...ROOTS.values()].filter(Boolean))
    output.push(_jsx('style', { href: `ex-root-${hash(css)}`, precedence: 'expressive-0', children: css }, `root-${hash(css)}`));

  for (const name of names)
    output.push(_jsx('style', { href: `ex-${name}`, precedence: `expressive-${depthOf(name)}`, children: RULES.get(name) }, name));

  return output;
}

function hash(text: string) {
  let value = 5381;
  for (let index = 0; index < text.length; index++) value = (value * 33) ^ text.charCodeAt(index);
  return (value >>> 0).toString(36);
}

function host(fiber: Rendered, render: () => unknown) {
  return settle(authoring(fiber, () => renderComponent(fiber, render)));
}

function authoring<T>(fiber: Rendered, render: () => T) {
  const previous = author;

  author = fiber;

  try {
    return render();
  } finally {
    author = previous;
  }
}

function settle({ output, appearance }: { output: unknown; appearance: Appearance | undefined }) {
  return emit(() => walk(output, appearance!));
}

function emit(walked: () => unknown) {
  if (!onServer()) return _jsxs(Fragment, { children: [null, walked()] });

  const outer = used;
  used = new Set();

  try {
    const resolved = walked();
    return _jsxs(Fragment, { children: [tags(), resolved] });
  } finally {
    used = outer;
  }
}

function walk(value: unknown, appearance: Appearance): unknown {
  if (!Array.isArray(value)) return iterable(value) ? walk([...value], appearance) : place(value, appearance);

  const next = value.map((each) => walk(each, appearance));

  return next.every((each, index) => each === value[index]) ? value : next;
}

function iterable(value: any): value is Iterable<unknown> {
  return !!value && typeof value == 'object' && !isValidElement(value) && typeof value[Symbol.iterator] == 'function';
}

function clone(from: any, props: Record<string, any>) {
  return { ...from, props };
}

function place(value: unknown, inherited: Appearance): unknown {
  if ((value as any)?.$$typeof === PORTAL) {
    const portal = value as any;
    const children = walk(portal.children, inherited);

    return children === portal.children ? portal : { ...portal, children };
  }

  if (!isValidElement(value) || Object.getPrototypeOf(value) !== Object.prototype) return value;
  if (!active && !(AUTHOR in (value.props as object))) return value;

  const appearance = authorAppearance(authorOf(value), inherited)!;
  const { type } = value as any;
  const props = value.props as Record<string, any>;

  if (typeof type == 'string') return element(value, type, props, appearance);

  if (type === Fragment || typeof type == 'symbol' || [CONTEXT, PROVIDER, CONSUMER].includes(type?.$$typeof)) {
    const next = { ...props };
    let changed = false;

    for (const key of ['children', 'fallback'])
      if (key in props) {
        next[key] = scoped(props[key], appearance, true);
        if (next[key] !== props[key]) changed = true;
      }

    return changed ? clone(value, next) : value;
  }

  if (!hosts(type)) return handoff(value, props, inherited);

  const resolved = placeComponent(typeof type == 'function' ? type : Function, props, appearance);
  const stale = INCOMING.has(props) && !same(INCOMING.get(props), resolved.appearance);
  const output: any = resolved.props === props && !stale ? value : clone(value, { ...resolved.props });

  if (resolved.props !== props) output.props.style = pack(resolved.props.style);

  INCOMING.set(output.props, resolved.appearance);
  return output;
}

function same(a: Appearance | undefined, b: Appearance | undefined) {
  return a === b || !!a && !!b && a.lexical === b.lexical && a.entries.length == b.entries.length && a.entries.every((entry, index) => entry.style === b.entries[index].style);
}

function shallow(a: Record<string, unknown>, b: Record<string, unknown>) {
  const keys = Object.keys(a);
  return keys.length == Object.keys(b).length && keys.every((key) => Object.is(a[key], b[key]));
}

function scoped(value: unknown, appearance: Appearance, tagged?: boolean): unknown {
  if (typeof value != 'function') return walk(value, appearance);

  return tagged
    ? (...args: unknown[]) => emit(() => walk(value(...args), appearance))
    : (...args: unknown[]) => walk(value(...args), appearance);
}

function hosts(type: any) {
  return WRAPPERS.has(type) || HOSTED.has(type) || type === Component || type?.prototype instanceof Component;
}

/** Fold a style list into one object, so a library may spread it - Radix merges a slot's style with its child's. */
function pack(style: unknown[]) {
  const [rules, ...parts] = style.flat(Infinity as 1);
  const objects = parts.filter((part) => typeof part == 'object');
  const key = {};

  PACKED.set(key, [rules, ...parts.filter((part) => typeof part != 'object')]);

  return Object.assign({}, ...objects, { [Symbol('rules')]: key });
}

function unpack(style: any): any {
  if (!style || typeof style != 'object') return style;

  const packed = Object.getOwnPropertySymbols(style).flatMap((symbol) => PACKED.get(style[symbol]) || []);

  return packed.length ? [...packed, style] : style;
}

/** Props with `style` as the engine reads it - one copy per props, as renders compare them. */
function unpacked<P extends Record<string, any>>(props: P): P {
  const style = unpack(props.style);

  if (style === props.style) return props;

  let output = UNPACKED.get(props) as P | undefined;
  if (!output) UNPACKED.set(props, (output = { ...props, style }));

  return output;
}

function engineStyle(style: unknown) {
  return typeof style == 'string' || Array.isArray(style) || !!style && typeof style == 'object' && Object.getOwnPropertySymbols(style).length > 0;
}

function handoff(value: unknown, given: Record<string, any>, appearance: Appearance) {
  const props = unpacked(given);
  const plain: Record<string, any> = {};
  const { author, entries } = appearance;
  let changed = false;

  for (const name in props)
    if (FLAG.test(name)) changed = true;
    else plain[name] = props[name];

  const { className } = plain;
  const parts = [plain.style].flat(Infinity as 1);
  const style = parts.find((part) => typeof part == 'function');

  if (entries.length || engineStyle(plain.style)) {
    const own = { className: typeof className == 'string' ? className : undefined, style: parts.filter((part) => typeof part != 'function') };
    const { claim } = styleElement(styles(), '', own, { author, entries });
    const declarations = claim.declarations;
    const added = claim.className;

    if (used) for (const name of added.split(' ')) used.add(name);

    if (typeof className == 'function') plain.className = (...args: unknown[]) => [className(...args), added].filter(Boolean).join(' ');
    else if (added) plain.className = added;
    else delete plain.className;

    if (typeof style == 'function') plain.style = (...args: unknown[]) => ({ ...declarations, ...style(...args) });
    else if (Object.keys(declarations).length) plain.style = declarations;
    else delete plain.style;

    changed = true;
  }

  const scope = { author, context: appearance.context, entries: [] };

  for (const name in plain)
    if (name == 'children' || isValidElement(plain[name])) {
      plain[name] = scoped(plain[name], scope);
      if (plain[name] !== props[name]) changed = true;
    }

  return changed ? clone(value, plain) : value;
}

function element(value: unknown, type: string, given: Record<string, any>, appearance: Appearance) {
  const props = unpacked(given);
  const { claim, inner } = styleElement(styles(), type, props, appearance);
  const next: Record<string, any> = {};
  let changed = claim.className !== (props.className || '');

  for (const name in props) {
    if (name[0] == '_') {
      changed = true;
      continue;
    }
    if (name != 'className' && name != 'style' && name != 'children') next[name] = props[name];
  }

  const style = props.style;
  const declarations = claim.declarations;
  const keys = Object.keys(declarations);

  if (style === undefined ? keys.length : typeof style != 'object' || Array.isArray(style) || keys.length != Object.keys(style).length || keys.some((key) => style[key] !== declarations[key]))
    changed = true;

  if (claim.className) next.className = claim.className;
  if (used) for (const name of claim.className.split(' ')) if (name) used.add(name);
  if (keys.length) next.style = declarations;

  if ('children' in props) {
    next.children = walk(props.children, inner!);
    if (next.children !== props.children) changed = true;
  }

  return changed ? clone(value, next) : value;
}

function useRecord(type: object, props: Record<string, any>) {
  const handle = useRef<Rendered>(undefined);
  const record = (handle.current ||= { kind: 'function', type, props });
  const sub = SUBS.get(type as Function);

  record.type = typeof sub == 'function' ? sub() : type;
  record.props = unpacked(props);
  record.method = typeof sub == 'function' ? undefined : sub;
  record.appearance = INCOMING.get(props);
  return record;
}

function wrap(type: Function, as: object = type) {
  if (type.prototype?.isReactComponent || WRAPPERS.has(type)) return type;

  let wrapper = WRAPPED.get(as);

  if (!wrapper) {
    wrapper = (props: Record<string, any>) => {
      const record = useRecord(as, props);
      return host(record, () => type(record.props));
    };
    Object.defineProperties(wrapper, { name: { value: type.name }, displayName: { get: () => (as as any).displayName } });
    WRAPPED.set(as, wrapper);
    WRAPPERS.add(wrapper);
    ORIGINAL.set(wrapper, as);
  }

  return wrapper;
}

function hostRender(as: object, render: Function) {
  const hosted = (props: Record<string, any>) => {
    const record = useRecord(as, props);

    return host(record, () => {
      const rest = Object.getOwnPropertyDescriptors(record.props);
      delete rest.ref;
      return render(Object.defineProperties({}, rest), props.ref);
    });
  };

  Object.defineProperties(hosted, { name: { value: render.name }, displayName: { get: () => (as as any).displayName } });
  WRAPPERS.add(hosted);
  return hosted as any;
}

function hostComponent(instance: Component, render: Function, props: Record<string, any>) {
  let record = RECORDS.get(instance.is);

  if (!record) {
    const pending: Rendered = { kind: 'component', type: instance.constructor, props, instance };

    if (!wanted(instance.constructor, props)) {
      let read = false;
      const given = 'style' in props ? Object.defineProperty({ ...props }, 'style', { enumerable: true, get: () => (read = true, props.style) }) : props;
      const output = authoring(pending, () => render.call(instance, given));

      if (!WROTE.has(pending)) return emit(() => output);

      RECORDS.set(instance.is, pending);
      return settle(renderComponent(pending, () => (read && pending.props!.style, output)));
    }

    RECORDS.set(instance.is, (record = pending));
  }

  record.type = instance.constructor;
  record.props = unpacked(props);
  record.instance = instance;
  record.appearance = INCOMING.get(props);

  return host(record, () => render.call(instance, record!.props));
}

export { hostComponent, mark, original, portals, root, stamp, wrap };
