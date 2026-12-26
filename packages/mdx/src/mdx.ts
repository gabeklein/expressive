import { Component } from '@expressive/mvc';
import { Route, type JSX } from '@expressive/dev';
import { childrenOf, isElement, propsOf } from '@expressive/dev/jsx-runtime';

import type { Entry } from './toc';

const TAGS = [
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'a',
  'strong',
  'em',
  'del',
  'hr',
  'br',
  'img',
  'code',
  'pre',
  'blockquote',
  'ul',
  'ol',
  'li',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'input',
  'sup',
  'section',
  'span'
] as const;

export namespace Mdx {
  export type Tag = (typeof TAGS)[number];
  export type Element = JSX.ElementType;
  export type Components = { [K in Tag]?: Element } & {
    [name: string]: Element | undefined;
  };
  /** A page as the route tree declares it. */
  export type Page = { label?: string; meta?: Record<string, any> };
}

/**
 * A `Route` for a section of MDX pages: its `Layout` frames them, and they render through its components.
 *
 * A field overrides a markdown element (`h1 = Heading`). A PascalCase method, or field, is a component named in MDX:
 * `Card() {}` is `<Card />`. What a section leaves out comes from the nearest `Mdx` above it that has it, bound to
 * that one, so a nested section extends `Mdx` and states only what differs. `Layout` and Route's other hooks are not
 * components, and each stays its own section's.
 *
 * Fields are props, so a URL param the section takes can't be named for an element - `[code]` fails.
 */
export class Mdx extends Route {
  h1?: Mdx.Element = undefined;
  h2?: Mdx.Element = undefined;
  h3?: Mdx.Element = undefined;
  h4?: Mdx.Element = undefined;
  h5?: Mdx.Element = undefined;
  h6?: Mdx.Element = undefined;
  p?: Mdx.Element = undefined;
  a?: Mdx.Element = undefined;
  strong?: Mdx.Element = undefined;
  em?: Mdx.Element = undefined;
  del?: Mdx.Element = undefined;
  hr?: Mdx.Element = undefined;
  br?: Mdx.Element = undefined;
  img?: Mdx.Element = undefined;
  code?: Mdx.Element = undefined;
  pre?: Mdx.Element = undefined;
  blockquote?: Mdx.Element = undefined;
  ul?: Mdx.Element = undefined;
  ol?: Mdx.Element = undefined;
  li?: Mdx.Element = undefined;
  table?: Mdx.Element = undefined;
  thead?: Mdx.Element = undefined;
  tbody?: Mdx.Element = undefined;
  tr?: Mdx.Element = undefined;
  th?: Mdx.Element = undefined;
  td?: Mdx.Element = undefined;
  input?: Mdx.Element = undefined;
  sup?: Mdx.Element = undefined;
  section?: Mdx.Element = undefined;
  span?: Mdx.Element = undefined;

  /**
   * Headings of the page rendered below, in a nested section too, for a table of contents.
   *
   * Empty until that page renders - read it after the content in the tree, or hydration rebuilds the page.
   */
  toc: Entry[] = [];

  /**
   * The page at the current path, in a nested section too.
   *
   * `label` is its frontmatter's `title`, `meta` the rest. Known before the page loads, so `Layout` can place a title above it. Empty where no page matches.
   * An index page with no `label` or `meta` has its section's.
   */
  get page(): Mdx.Page {
    const { base, children, label, meta, to } = this;

    return shown(this, { children, label, meta, to }, base) || {};
  }

  private get outer(): Mdx | undefined {
    return this.get(Mdx, false);
  }
}

const PLAIN: Mdx.Components = Object.fromEntries(TAGS.map((tag) => [tag, tag]));

const HOOKS = new Set(['Layout', 'Index', 'Default', 'Fallback', 'Catch']);

const OWNER = new WeakMap<Mdx, Compiled>();

/** What a page of an `Mdx` waits for before it renders, calling `show` as it is on screen. */
export const STAGES = new WeakMap<
  Mdx,
  (page: Compiled, show: () => void) => Promise<void> | undefined
>();

/** Not a field, whose change would render the page outside the navigation it waits in. */
const HELD = new WeakMap<Compiled, Promise<void>>();

const ACCEPTS = Symbol.for('@expressive/dev#accepts');

type Declared = Mdx.Page & {
  to?: string;
  as?: { [ACCEPTS]?(match: Route['match']): boolean };
  children?: Component.Node;
  none?: boolean;
};

/** The page a declared route, or one below it, serves at the current path - empty where the route claims the path but shows none. */
function shown(
  route: Route,
  { children, label, meta, as, to = '' }: Declared,
  base: string
): Mdx.Page | undefined {
  const { match, segment } = route.router;
  const path = base + segment(to);
  const below = match(path, '*');
  const refused = as?.[ACCEPTS]?.(below?.params) === false;
  const declared = childrenOf(children)
    .filter(isElement)
    .map((node) => propsOf(node) as Declared);
  const routes = declared.filter(({ none }) => !none);

  for (const inner of routes) {
    const entry = inner.to
      ? inner
      : { ...inner, label: inner.label ?? label, meta: inner.meta ?? meta };
    const found = shown(route, entry, path);

    if (found) return refused ? {} : found;
  }

  if ((!routes.length || to.endsWith('*')) && match(base, to))
    return refused ? {} : { label, meta };
  if (routes.length < declared.length && below) return {};
}

/** An `Mdx`, then each one above it. */
export const outward = (mdx?: Mdx): Mdx[] =>
  mdx ? [mdx, ...outward(mdx['outer'])] : [];

/** The source of the page an `Mdx` shows, known with its `toc`. */
export const sourceOf = (mdx: Mdx) => OWNER.get(mdx.is)?.file;

/** Whether a URL param of this name reaches a route. */
const isParam = (route: Route['parent'], name: string): boolean =>
  !!route && (name in { ...route.match } || isParam(route.parent, name));

/** The components an `Mdx` has itself. */
function own(mdx: Mdx): Mdx.Components {
  const values = mdx as unknown as Record<string, unknown>;
  const names = new Set<string>(TAGS);
  const named = (key: string) =>
    /^[A-Z]/.test(key) && !HOOKS.has(key) && names.add(key);

  for (const key in mdx) named(key);
  for (
    let proto = Object.getPrototypeOf(mdx.is);
    proto !== Mdx.prototype;
    proto = Object.getPrototypeOf(proto)
  )
    Object.getOwnPropertyNames(proto).forEach(named);

  const found = [...names]
    .map((key) => [key, values[key]] as const)
    .filter(
      ([, value]) => typeof value == 'string' || typeof value == 'function'
    );
  const param = found.find(
    ([key, value]) => typeof value == 'string' && isParam(mdx.is, key)
  );

  if (param)
    throw new Error(
      `${mdx.constructor.name}: the URL param [${param[0]}] sets the component for \`${param[0]}\` - rename the param.`
    );

  return Object.fromEntries(found) as Mdx.Components;
}

/**
 * What a compiled `.mdx` module renders through, publishing its `toc` to each `Mdx` above while it shows.
 *
 * One inside another - an imported partial - publishes nothing, whichever `Mdx` is nearer.
 *
 * @internal
 */
export class Compiled extends Component {
  toc: Entry[] = [];
  /** Its source, from the project's root. */
  file = '';

  protected new() {
    if (this.get(Compiled, false)) return;

    const self = this.is;
    const sections = outward(this.get(Mdx, false)).map((mdx) => mdx.is);

    const publish = ({ toc }: Compiled) =>
      sections.forEach((mdx) => {
        OWNER.set(mdx, self);
        mdx.toc = toc;
      });

    const show = () => {
      publish(self);
      self.get(publish);
    };
    const stage = sections.map((mdx) => STAGES.get(mdx)).find(Boolean);
    const held = stage?.(self, show);

    if (held)
      HELD.set(
        self,
        held.then(() => void HELD.delete(self))
      );
    else show();

    return () =>
      sections.forEach((mdx) => {
        if (OWNER.get(mdx) !== self) return;

        OWNER.delete(mdx);
        mdx.toc = [];
      });
  }

  render() {
    const { is: self, props } = this;
    const held = HELD.get(self);

    if (held) throw held;

    return (props as { children?: Component.Node }).children;
  }
}

/**
 * Called by compiled MDX during render: the components of the nearest `Mdx`, filled in from those above it.
 *
 * An element none of them overrides is a plain intrinsic.
 */
export function useMDXComponents(): Mdx.Components {
  const mdx = Mdx.get(false);

  if (!mdx) return PLAIN;

  return Object.assign({}, PLAIN, ...outward(mdx).reverse().map(own));
}
