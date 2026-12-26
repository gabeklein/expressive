import { Link, type JSX } from '@expressive/dev';

import { Mdx, outward, useMDXComponents } from './mdx';
import { style } from './theme';

/** Another site, by scheme or host. */
const elsewhere = /^(https?:)?\/\//;
/** A path whose last part has an extension. */
const file = /\.\w+$/;

type Props<T extends keyof JSX.IntrinsicElements> = JSX.IntrinsicElements[T];

export function Title(props: Props<'h1'>) {
  return <h1 {...props} />;
}

style(Title, ($) => ({
  margin: 0,
  fontSize: '1.75rem',
  fontWeight: 600,
  lineHeight: 1.5,
  color: $.ink
}));

export function Permalink({ id, children }: Props<'a'>) {
  return <a href={`#${id}`}>{children}</a>;
}

style(Permalink, ($) => ({
  color: 'inherit',
  textDecoration: 'none',
  ':hover::after': { content: "' #'", color: $.soft }
}));

export function H2({ children, ...props }: Props<'h2'>) {
  return (
    <h2 {...props}>
      <Permalink id={props.id}>{children}</Permalink>
    </h2>
  );
}

style(H2, { heading: '1.5rem', margin: [64, 0, 24] });

export function H3({ children, ...props }: Props<'h3'>) {
  return (
    <h3 {...props}>
      <Permalink id={props.id}>{children}</Permalink>
    </h3>
  );
}

style(H3, { heading: '1.25rem', margin: [32, 0, 12] });

export function H4({ children, ...props }: Props<'h4'>) {
  return (
    <h4 {...props}>
      <Permalink id={props.id}>{children}</Permalink>
    </h4>
  );
}

style(H4, { heading: '1rem', margin: [32, 0, 12] });

export function Paragraph(props: Props<'p'>) {
  return <p {...props} />;
}

style(Paragraph, ($) => ({ margin: [$.gap, 0] }));

/** Stays in the app for a path below the outermost `Mdx`, unless it names a file. Another site opens in a new tab, and a relative link is the browser's. */
export function Jump({
  href = '',
  ...props
}: Omit<Props<'a'>, 'href'> & { href?: string }) {
  const section = outward(Mdx.get()).at(-1)!.resolve('.').replace(/\/$/, '');
  const [path] = href.split(/[?#]/);
  const inside =
    path[0] == '/' && `${path}/`.startsWith(`${section}/`) && !file.test(path);

  if (elsewhere.test(href))
    return <a target="_blank" rel="noreferrer" {...props} href={href} />;
  if (inside) return <Link {...props} to={href} />;

  return <a {...props} href={href} />;
}

export function Anchor(props: Parameters<typeof Jump>[0]) {
  return <Jump {...props} />;
}

style(Anchor, ($) => ({
  color: $.ink,
  fontWeight: 500,
  textDecorationThickness: '1.5px',
  textUnderlineOffset: '3.5px',
  ':hover': { opacity: 0.8 }
}));

export function List(props: Props<'ul'>) {
  return <ul {...props} />;
}

style(List, ($) => ({
  margin: [$.gap, 0],
  paddingInlineStart: 16,
  '::marker': { color: $.soft }
}));

export function Numbered(props: Props<'ol'>) {
  return <ol {...props} />;
}

style(Numbered, ($) => ({
  margin: [$.gap, 0],
  paddingInlineStart: 26,
  '::marker': { color: $.soft }
}));

export function Item(props: Props<'li'>) {
  return <li {...props} />;
}

style(Item, { margin: [8, 0], ':has(> input)': { listStyle: 'none' } });

export function Quote({
  'data-callout': type,
  ...props
}: Props<'blockquote'> & { 'data-callout'?: string }) {
  const { Callout } = useMDXComponents();

  if (type && Callout) return <Callout type={type}>{props.children}</Callout>;

  return <blockquote data-callout={type} {...props} _quote />;
}

style(Quote, ($) => ({
  _quote: {
    margin: [$.gap, 0],
    paddingInlineStart: 16,
    borderInlineStart: ['4px', 'solid', $.line],
    color: $.ink,
    fontStyle: 'italic',
    fontWeight: 500
  }
}));

export function Divider(props: Props<'hr'>) {
  return <hr {...props} />;
}

style(Divider, ($) => ({ margin: [40, 0], border: 0, edge: 'Top' }));

export function Picture(props: Props<'img'>) {
  return <img {...props} />;
}

style(Picture, { maxWidth: '100%', height: 'auto' });

export function Table(props: Props<'table'>) {
  return (
    <div _frame>
      <table {...props} />
    </div>
  );
}

style(Table, ($) => ({
  _frame: {
    margin: [$.gap, 0],
    overflowX: 'auto',
    edge: true,
    borderRadius: $.radius,
    background: $.raised
  },
  _table: {
    borderCollapse: 'collapse',
    width: '100%',
    minWidth: 'max-content',
    fontSize: '0.875rem',
    lineHeight: 1.7
  }
}));

export function Head(props: Props<'th'>) {
  return <th {...props} />;
}

style(Head, ($) => ({
  textAlign: 'start',
  padding: 10,
  background: $.fill,
  color: $.ink,
  fontWeight: 600,
  ':not(:first-child)': { edge: 'InlineStart' }
}));

export function Cell(props: Props<'td'>) {
  return <td {...props} />;
}

style(Cell, ($) => ({
  padding: 10,
  edge: 'Top',
  ':not(:first-child)': { edge: 'InlineStart' }
}));
