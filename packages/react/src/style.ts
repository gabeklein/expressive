import { Component } from '@expressive/mvc';
import * as React from 'react';
import { Fragment, forwardRef, isValidElement, lazy, memo } from 'react';
import { jsx as base, jsxs } from 'react/jsx-runtime';

import { authorAppearance, placeComponent, renderComponent, styleElement } from './jsx-internals';
import type { Appearance, Declaration, Rendered as Tracked, Styles } from './jsx-internals';
import { SUBS } from './styling';

export { style, Style, Css } from './jsx-internals';

interface Rendered extends Tracked {
  kind: 'component' | 'function';
  type: object;
  props: Record<string, any>;
}

const AUTHOR = Symbol('author');
const RECORDS = new WeakMap<object, Rendered>();
const EXOTIC = new WeakMap<object, object>();
const HOSTED = new WeakSet<object>();
const MEMO = Symbol.for('react.memo');
const FORWARD = Symbol.for('react.forward_ref');
const LAZY = Symbol.for('react.lazy');
const PORTAL = Symbol.for('react.portal');
const CONTEXT = Symbol.for('react.context');
const PROVIDER = Symbol.for('react.provider');
const INCOMING = new WeakMap<object, Appearance | undefined>();
const REFS = new WeakMap<object, Appearance | undefined>();
const WRAPPED = new WeakMap<object, Function>();
const WRAPPERS = new WeakSet<Function>();
const FLAG = /^_[A-Za-z]/;
const noop = () => {};

let author: Rendered | undefined;
let active = false;

function jsx(type: any, props: Record<string, any>, key: unknown) {
  return (Array.isArray(props.children) ? jsxs : base)(type, props, key == null ? undefined : String(key));
}

function activate() {
  active = true;

  if (Number(React.version?.split('.')[0]) < 19)
    console.error(`[expressive] Styled JSX needs React 19 - ${React.version} keeps refs off props, so restyled elements would lose them.`);
}

/** Stamp the rendering author into props; a symbol key survives `cloneElement` and `Children.toArray`. */
function stamp<P>(props: P): P {
  if (!active) activate();

  if (props && typeof props == 'object') {
    if (author) (props as any)[AUTHOR] = author;
    else if (AUTHOR in props) delete (props as any)[AUTHOR];
  }
  return props;
}

function authorOf(value: any): Rendered | undefined {
  return value?.props?.[AUTHOR];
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
    case MEMO:
      hosted = memo(typeof type.type == 'function' ? wrap(type.type, type) : root(type.type), type.compare);
      break;
    case FORWARD:
      hosted = forwardRef(hostRender(type, type.render));
      break;
    case LAZY:
      hosted = lazy(() => new Promise<{ default: any }>((resolve, reject) => {
        const attempt = () => {
          try {
            resolve({ default: root(type._init(type._payload)) });
          } catch (thrown: any) {
            if (thrown && typeof thrown.then == 'function') thrown.then(attempt, reject);
            else reject(thrown);
          }
        };
        attempt();
      }));
      break;
    default:
      return type;
  }

  HOSTED.add(hosted!);
  EXOTIC.set(type, hosted!);
  return hosted;
}

const UNITLESS = new Set(
  ('animationIterationCount aspectRatio columnCount columns fillOpacity flex flexGrow flexShrink fontWeight gridArea ' +
  'gridColumn gridRow lineHeight opacity order orphans scale strokeOpacity strokeWidth tabSize widows zIndex zoom').split(' ')
);

function kebab(key: string) {
  return key.startsWith('--') ? key : key.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`);
}

function serialize(declarations: Declaration) {
  return Object.keys(declarations)
    .filter((key) => declarations[key] != null && declarations[key] !== '')
    .map((key) => {
      const value = declarations[key];
      const css = typeof value == 'number' && value !== 0 && !key.startsWith('--') && !UNITLESS.has(key) ? `${value}px` : String(value);
      return `${kebab(key)}: ${css};`;
    })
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
    if (!name) return;
    RULES.set(name, (RULES.get(name) ? RULES.get(name) + '\n' : '') + rule);
    ORDER.splice(index, 0, name);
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

function styles(): Styles {
  return onServer() ? server : page();
}

function depthOf(name: string) {
  const match = /-d(\d+)(?=-|$)/.exec(name);
  return Math.min(match ? Number(match[1]) : 0, DEPTHS - 1);
}

/** Precedence groups lead with a placeholder per depth, so a caller's rule follows the callee's base whatever renders first. */
function tags() {
  const output: unknown[] = [];

  for (let depth = 0; depth < DEPTHS; depth++)
    output.push(base('style', { href: `ex-order-${depth}`, precedence: `expressive-${depth}`, children: '/**/' }, `order-${depth}`));

  for (const css of ROOTS.values())
    if (css) output.push(base('style', { href: `ex-root-${hash(css)}`, precedence: 'expressive-0', children: css }, `root-${hash(css)}`));

  const names = [...used!].filter((name) => RULES.has(name)).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));

  for (const name of names)
    output.push(base('style', { href: `ex-${name}`, precedence: `expressive-${depthOf(name)}`, children: RULES.get(name) }, name));

  return names.length ? output : null;
}

function hash(text: string) {
  let value = 5381;
  for (let index = 0; index < text.length; index++) value = (value * 33) ^ text.charCodeAt(index);
  return (value >>> 0).toString(36);
}

/** A hosted render returns `[tags, output]` on server and client alike, so `useId` paths match across hydration. */
function host(fiber: Rendered, render: () => unknown) {
  const previous = author;

  author = fiber;

  let rendered: { output: unknown; appearance: Appearance | undefined };

  try {
    rendered = renderComponent(fiber, render);
  } finally {
    author = previous;
  }

  if (!onServer())
    return jsxs(Fragment, { children: [null, walk(rendered.output, rendered.appearance)] });

  const outer = used;
  used = new Set();

  try {
    const resolved = walk(rendered.output, rendered.appearance);
    return jsxs(Fragment, { children: [tags(), resolved] });
  } finally {
    used = outer;
  }
}

function walk(value: unknown, appearance: Appearance | undefined): unknown {
  if (!Array.isArray(value)) return place(value, appearance);

  const next = value.map((each) => walk(each, appearance));

  return next.every((each, index) => each === value[index]) ? value : next;
}

function clone(from: any, type: any, props: Record<string, any>) {
  const output: any = jsx(type, props, from.key);

  if (from._store && output._store) output._store.validated = from._store.validated;
  return output;
}

function place(value: unknown, inherited: Appearance | undefined): unknown {
  if ((value as any)?.$$typeof === PORTAL) {
    const portal = value as any;
    const children = walk(portal.children, inherited);

    return children === portal.children ? portal : { ...portal, children };
  }

  if (!isValidElement(value) || Object.getPrototypeOf(value) !== Object.prototype) return value;

  const appearance = authorAppearance(authorOf(value), inherited);
  const { type } = value as any;
  const props = value.props as Record<string, any>;

  if (typeof type == 'string') return element(value, type, props, appearance);

  if (type === Fragment || typeof type == 'symbol' || type?.$$typeof === CONTEXT || type?.$$typeof === PROVIDER) {
    const next = { ...props };
    let changed = false;

    for (const key of ['children', 'fallback'])
      if (key in props) {
        next[key] = walk(props[key], appearance);
        if (next[key] !== props[key]) changed = true;
      }

    return changed ? clone(value, type, next) : value;
  }

  if (!hosts(type)) return handoff(value, type, props, inherited);

  const resolved = placeComponent(typeof type == 'function' ? type : noop, props, appearance);
  const output: any = resolved.props === props ? value : clone(value, type, { ...resolved.props });
  const { ref } = output.props;

  INCOMING.set(output.props, resolved.appearance);
  if (ref && (typeof ref == 'object' || typeof ref == 'function')) REFS.set(ref, resolved.appearance);

  return output;
}

function hosts(type: any) {
  return WRAPPERS.has(type) || HOSTED.has(type) || type === Component || type?.prototype instanceof Component;
}

function engineStyle(style: unknown) {
  return typeof style == 'string' || Array.isArray(style) || !!style && typeof style == 'object' && Object.getOwnPropertySymbols(style).length > 0;
}

/**
 * A component a library made with React's own runtime gets plain React props:
 * engine styling resolves to `className` and a `style` object, flags drop,
 * and children keep their author's rules. A copied author stamp is ignored.
 */
function handoff(value: unknown, type: unknown, props: Record<string, any>, appearance: Appearance | undefined) {
  const plain: Record<string, any> = {};
  const entries = appearance?.entries || [];
  let changed = false;

  for (const name in props)
    if (FLAG.test(name)) changed = true;
    else plain[name] = props[name];

  const { className, style } = plain;

  if (entries.length || engineStyle(style)) {
    const own = { className: typeof className == 'string' ? className : undefined, style: typeof style == 'function' ? undefined : style };
    const { claim } = styleElement(styles(), '', own, { author: appearance?.author, entries });
    const declarations = claim.declarations;
    const added = claim.className;

    if (used) for (const name of added.split(' ')) if (name) used.add(name);

    if (typeof className == 'function') plain.className = (...args: unknown[]) => [className(...args), added].filter(Boolean).join(' ');
    else if (added) plain.className = added;
    else delete plain.className;

    if (typeof style == 'function') plain.style = (...args: unknown[]) => ({ ...declarations, ...style(...args) });
    else if (Object.keys(declarations).length) plain.style = declarations;
    else delete plain.style;

    changed = true;
  }

  if ('children' in props) {
    plain.children = walk(props.children, appearance && { author: appearance.author, entries: [] });
    if (plain.children !== props.children) changed = true;
  }

  return changed ? clone(value, type, plain) : value;
}

function element(value: unknown, type: string, props: Record<string, any>, appearance: Appearance | undefined) {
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
    next.children = walk(props.children, inner);
    if (next.children !== props.children) changed = true;
  }

  return changed ? clone(value, type, next) : value;
}

/** One record per mounted component, so elements memoized across renders keep their author. */
function useRecord(type: object, props: Record<string, any>, ref?: unknown) {
  const handle: { current?: Rendered } = React.useRef ? React.useRef<Rendered>(undefined) : {};
  const record = (handle.current ||= { kind: 'function', type, props });

  record.type = type;
  record.props = props;
  record.method = SUBS.get(type as Function);
  record.appearance = INCOMING.has(props) ? INCOMING.get(props) : ref ? REFS.get(ref as object) : undefined;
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
    Object.defineProperty(wrapper, 'name', { value: type.name });
    WRAPPED.set(as, wrapper);
    WRAPPERS.add(wrapper);
  }

  return wrapper;
}

function hostRender(as: object, render: Function) {
  const hosted = (props: Record<string, any>, ref: unknown) => {
    const record = useRecord(as, props, ref);
    return host(record, () => render(record.props, ref));
  };

  Object.defineProperty(hosted, 'name', { value: render.name });
  return hosted as any;
}

/** Host a class Component's render; inert until the styled JSX runtime has run. */
function hostComponent(instance: Component, render: Function, props: Record<string, any>) {
  if (!active) return render.call(instance, props);

  let record = RECORDS.get(instance.is);

  if (!record) RECORDS.set(instance.is, (record = { kind: 'component', type: instance.constructor, props }));

  record.type = instance.constructor;
  record.props = props;
  record.instance = instance;
  record.appearance = INCOMING.get(props);

  return host(record, () => render.call(instance, record!.props));
}

export { hostComponent, root, stamp, wrap };
