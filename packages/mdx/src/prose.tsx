import type { Component } from '@expressive/mvc';

import { Callout, Card, Cards, Steps, Tabs } from './blocks';
import { Code, Pre } from './code';
import {
  Anchor,
  Cell,
  Divider,
  H2,
  H3,
  H4,
  Head,
  Item,
  List,
  Numbered,
  Paragraph,
  Picture,
  Quote,
  Table,
  Title
} from './elements';
import { Mdx } from './mdx';
import { scrolls } from './scroll';
import { style } from './theme';
import { transitions } from './transition';

/**
 * An `Mdx` with a neutral look for reading - a blog, a changelog, a policy.
 *
 * Extend it and replace any piece: a markdown element is a field, `Article` and `Layout` are methods.
 * A page can use `Callout`, `Tabs`, `Cards`, `Card` and `Steps` without importing them.
 * Its `--mdx-*` CSS variables set colors and spacing. Fonts are the page's, and colors follow its `color-scheme`.
 *
 * Each page opens at its top, or at the URL's hash.
 * A nested section extends `Mdx` - another `Prose` repeats the title.
 */
export class Prose extends Mdx {
  h1: Mdx.Element = Title;
  h2: Mdx.Element = H2;
  h3: Mdx.Element = H3;
  h4: Mdx.Element = H4;
  p: Mdx.Element = Paragraph;
  a: Mdx.Element = Anchor;
  ul: Mdx.Element = List;
  ol: Mdx.Element = Numbered;
  li: Mdx.Element = Item;
  blockquote: Mdx.Element = Quote;
  hr: Mdx.Element = Divider;
  img: Mdx.Element = Picture;
  code: Mdx.Element = Code;
  pre: Mdx.Element = Pre;
  table: Mdx.Element = Table;
  th: Mdx.Element = Head;
  td: Mdx.Element = Cell;

  Callout: Mdx.Element = Callout;
  Tabs: Mdx.Element = Tabs;
  Cards: Mdx.Element = Cards;
  Card: Mdx.Element = Card;
  Steps: Mdx.Element = Steps;

  constructor(props?: any, ...rest: any[]) {
    super(props, ...rest, scrolls, transitions);
  }

  /** The page, under its frontmatter's `title` and `description`. */
  protected Article({
    children
  }: {
    children?: Component.Node;
  }): Component.Node {
    const { h1: Title, page } = this;
    const { label, meta } = page;

    return (
      <article>
        {label && <Title>{label}</Title>}
        {meta?.description && <p _lead>{meta.description}</p>}
        {children}
      </article>
    );
  }

  protected Layout({
    children
  }: {
    children?: Component.Node;
  }): Component.Node {
    const { Article } = this;

    return (
      <main>
        <Article>{children}</Article>
      </main>
    );
  }
}

style(Prose, ($) => ({
  _Article: {
    fontSize: '1rem',
    lineHeight: 1.75,
    color: `color-mix(in oklab, ${$.ink} 90%, transparent)`,
    _lead: {
      margin: [16, 0, 48],
      fontSize: '1.125rem',
      lineHeight: 1.55,
      color: $.soft
    }
  },
  _Layout: { maxWidth: 720, margin: [0, 'auto'], padding: [48, 24] }
}));
