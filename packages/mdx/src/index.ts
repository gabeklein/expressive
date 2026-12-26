import { Component } from "@expressive/mvc";
import { Route, type JSX } from "@expressive/dev";
import { childrenOf, isElement, propsOf } from "@expressive/dev/jsx-runtime";

import type { Entry } from "./toc";

const TAGS = [
  "h1", "h2", "h3", "h4", "h5", "h6",
  "p", "a", "strong", "em", "del", "hr", "br", "img",
  "code", "pre", "blockquote",
  "ul", "ol", "li",
  "table", "thead", "tbody", "tr", "th", "td",
  "input", "sup", "section", "span",
] as const;

export namespace Content {
  export type Tag = (typeof TAGS)[number];
  export type Element = JSX.ElementType;
  export type Components = { [K in Tag]?: Element } & { [name: string]: Element | undefined };
  /** A page as the route tree declares it. */
  export type Page = { label?: string; meta?: Record<string, any> };
}

/**
 * A `Route` for a section of MDX pages: its `Layout` frames them, and they render through its components.
 *
 * A field overrides a markdown element (`h1 = Heading`). A PascalCase method, or field, is a component named in MDX:
 * `Card() {}` is `<Card />`. What a section leaves out comes from the nearest `Content` above it that has it, bound to
 * that one, so a nested section extends `Content` and states only what differs. `Layout` and Route's other hooks are not
 * components, and each stays its own section's.
 *
 * Fields are props, so a URL param the section takes can't be named for an element - `[code]` fails.
 */
export class Content extends Route {
  h1?: Content.Element = undefined;
  h2?: Content.Element = undefined;
  h3?: Content.Element = undefined;
  h4?: Content.Element = undefined;
  h5?: Content.Element = undefined;
  h6?: Content.Element = undefined;
  p?: Content.Element = undefined;
  a?: Content.Element = undefined;
  strong?: Content.Element = undefined;
  em?: Content.Element = undefined;
  del?: Content.Element = undefined;
  hr?: Content.Element = undefined;
  br?: Content.Element = undefined;
  img?: Content.Element = undefined;
  code?: Content.Element = undefined;
  pre?: Content.Element = undefined;
  blockquote?: Content.Element = undefined;
  ul?: Content.Element = undefined;
  ol?: Content.Element = undefined;
  li?: Content.Element = undefined;
  table?: Content.Element = undefined;
  thead?: Content.Element = undefined;
  tbody?: Content.Element = undefined;
  tr?: Content.Element = undefined;
  th?: Content.Element = undefined;
  td?: Content.Element = undefined;
  input?: Content.Element = undefined;
  sup?: Content.Element = undefined;
  section?: Content.Element = undefined;
  span?: Content.Element = undefined;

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
  get page(): Content.Page {
    const { base, children, label, meta, to } = this;

    return shown(this, { children, label, meta, to }, base) || {};
  }

  private get outer(): Content | undefined {
    return this.get(Content, false);
  }
}

const PLAIN: Content.Components = Object.fromEntries(TAGS.map(tag => [tag, tag]));

const HOOKS = new Set(["Layout", "Index", "Default", "Fallback", "Catch"]);

const OWNER = new WeakMap<Content, Compiled>();

const ACCEPTS = Symbol.for("@expressive/dev#accepts");

type Declared = Content.Page & {
  to?: string;
  as?: { [ACCEPTS]?(match: Route["match"]): boolean };
  children?: Component.Node;
  none?: boolean;
};

/** The page a declared route, or one below it, serves at the current path - empty where the route claims the path but shows none. */
function shown(route: Route, { children, label, meta, as, to = "" }: Declared, base: string): Content.Page | undefined {
  const { match, segment } = route.router;
  const path = base + segment(to);
  const below = match(path, "*");
  const refused = as?.[ACCEPTS]?.(below?.params) === false;
  const declared = childrenOf(children).filter(isElement).map(node => propsOf(node) as Declared);
  const routes = declared.filter(({ none }) => !none);

  for (const inner of routes) {
    const entry = inner.to ? inner : { ...inner, label: inner.label ?? label, meta: inner.meta ?? meta };
    const found = shown(route, entry, path);

    if (found) return refused ? {} : found;
  }

  if ((!routes.length || to.endsWith("*")) && match(base, to)) return refused ? {} : { label, meta };
  if (routes.length < declared.length && below) return {};
}

/** A `Content`, then each one above it. */
const outward = (mdx?: Content): Content[] => (mdx ? [mdx, ...outward(mdx["outer"])] : []);

/** Whether a URL param of this name reaches a route. */
const isParam = (route: Route["parent"], name: string): boolean => !!route && (name in { ...route.match } || isParam(route.parent, name));

/** The components a `Content` has itself. */
function own(mdx: Content): Content.Components {
  const values = mdx as unknown as Record<string, unknown>;
  const names = new Set<string>(TAGS);
  const named = (key: string) => /^[A-Z]/.test(key) && !HOOKS.has(key) && names.add(key);

  for (const key in mdx) named(key);
  for (let proto = Object.getPrototypeOf(mdx.is); proto !== Content.prototype; proto = Object.getPrototypeOf(proto)) Object.getOwnPropertyNames(proto).forEach(named);

  const found = [...names].map(key => [key, values[key]] as const).filter(([, value]) => typeof value == "string" || typeof value == "function");
  const param = found.find(([key, value]) => typeof value == "string" && isParam(mdx.is, key));

  if (param) throw new Error(`${mdx.constructor.name}: the URL param [${param[0]}] sets the component for \`${param[0]}\` - rename the param.`);

  return Object.fromEntries(found) as Content.Components;
}

/**
 * What a compiled `.mdx` module renders through, publishing its `toc` to each `Content` above while it shows.
 *
 * One inside another - an imported partial - publishes nothing, whichever `Content` is nearer.
 *
 * @internal
 */
export class Compiled extends Component {
  toc: Entry[] = [];

  protected new() {
    if (this.get(Compiled, false)) return;

    const self = this.is;
    const sections = outward(this.get(Content, false)).map(mdx => mdx.is);

    const publish = ({ toc }: Compiled) =>
      sections.forEach(mdx => {
        OWNER.set(mdx, self);
        mdx.toc = toc;
      });

    publish(this);
    this.get(publish);

    return () =>
      sections.forEach(mdx => {
        if (OWNER.get(mdx) !== self) return;

        OWNER.delete(mdx);
        mdx.toc = [];
      });
  }
}

/**
 * Called by compiled MDX during render: the components of the nearest `Content`, filled in from those above it.
 *
 * An element none of them overrides is a plain intrinsic.
 */
export function useMDXComponents(): Content.Components {
  const mdx = Content.get(false);

  if (!mdx) return PLAIN;

  return Object.assign({}, PLAIN, ...outward(mdx).reverse().map(own));
}
