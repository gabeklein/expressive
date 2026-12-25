import { Component } from "@expressive/mvc";
import { Route, type JSX } from "@expressive/dev";

import type { Entry } from "./toc";

const TAGS = [
  "h1", "h2", "h3", "h4", "h5", "h6",
  "p", "a", "strong", "em", "del", "hr", "br", "img",
  "code", "pre", "blockquote",
  "ul", "ol", "li",
  "table", "thead", "tbody", "tr", "th", "td",
  "input", "sup", "section", "span",
] as const;

export namespace Mdx {
  export type Tag = (typeof TAGS)[number];
  export type Element = JSX.ElementType;
  export type Components = { [K in Tag]?: Element } & { wrapper?: Element; [name: string]: Element | undefined };
}

/**
 * A `Route` for a section of MDX pages, and the components they render through.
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
   * Wraps the whole document, given the content's props and `children`.
   *
   * `Content.get()` in it has the page's `frontmatter` and `toc` from the first render, hydration included.
   */
  wrapper?: Mdx.Element = undefined;

  private get outer(): Mdx | undefined {
    return this.get(Mdx, false);
  }
}

const PLAIN: Mdx.Components = Object.fromEntries(TAGS.map(tag => [tag, tag]));

const HOOKS = new Set(["Layout", "Index", "Default", "Fallback", "Catch"]);

const OWNER = new WeakMap<Mdx, Content>();

/** An `Mdx`, then each one above it. */
const outward = (mdx?: Mdx): Mdx[] => (mdx ? [mdx, ...outward(mdx["outer"])] : []);

/** Whether a URL param of this name reaches a route. */
const isParam = (route: Route["parent"], name: string): boolean => !!route && (name in { ...route.match } || isParam(route.parent, name));

/** The components an `Mdx` has itself. */
function own(mdx: Mdx): Mdx.Components {
  const values = mdx as unknown as Record<string, unknown>;
  const names = new Set<string>([...TAGS, "wrapper"]);
  const named = (key: string) => /^[A-Z]/.test(key) && !HOOKS.has(key) && names.add(key);

  for (const key in mdx) named(key);
  for (let proto = Object.getPrototypeOf(mdx.is); proto !== Mdx.prototype; proto = Object.getPrototypeOf(proto)) Object.getOwnPropertyNames(proto).forEach(named);

  const found = [...names].map(key => [key, values[key]] as const).filter(([, value]) => typeof value == "string" || typeof value == "function");
  const param = found.find(([key, value]) => typeof value == "string" && isParam(mdx.is, key));

  if (param) throw new Error(`${mdx.constructor.name}: the URL param [${param[0]}] sets the component for \`${param[0]}\` - rename the param.`);

  return Object.fromEntries(found) as Mdx.Components;
}

/**
 * Renders a compiled page, publishing its `toc` to each `Mdx` above while it shows.
 *
 * Content inside other content - an imported `.mdx` partial - publishes nothing, whichever `Mdx` is nearer.
 */
export class Content extends Component {
  /** Headings of this page. */
  toc: Entry[] = [];

  /** Frontmatter of this page - read it in `Mdx.wrapper`, for a title say. */
  frontmatter?: Record<string, unknown> = undefined;

  protected new() {
    if (this.get(Content, false)) return;

    const self = this.is;
    const sections = outward(this.get(Mdx, false)).map(mdx => mdx.is);

    const publish = ({ toc }: Content) =>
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
 * Called by compiled MDX during render: the components of the nearest `Mdx`, filled in from those above it.
 *
 * An element none of them overrides is a plain intrinsic.
 */
export function useMDXComponents(): Mdx.Components {
  const mdx = Mdx.get(false);

  if (!mdx) return PLAIN;

  return Object.assign({}, PLAIN, ...outward(mdx).reverse().map(own));
}
