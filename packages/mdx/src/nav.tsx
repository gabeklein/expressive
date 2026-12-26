import { Component, ref } from '@expressive/mvc';
import { Link, NavLinks, Route } from '@expressive/dev';
import { childrenOf, isElement, propsOf } from '@expressive/dev/jsx-runtime';

import { trim } from './scroll';
import { style } from './theme';
import type { Entry } from './toc';

type Row = Parameters<NavLinks['Group']>[0];

function Chevron() {
  return (
    <svg
      viewBox="0 0 24 24"
      width={15}
      height={15}
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

/** The section's pages in its order, a folder one that folds. */
export class Sidebar extends NavLinks {
  list = ref<HTMLUListElement>();

  protected new() {
    this.get(() => {
      const frame = requestAnimationFrame(() =>
        this.list.current
          ?.querySelector('[aria-current]')
          ?.scrollIntoView({ block: 'nearest' })
      );
      return () => cancelAnimationFrame(frame);
    });
  }

  List({ children }: { children?: Component.Node }) {
    return <ul ref={this.list}>{children}</ul>;
  }

  Item({ path, active, label }: Row) {
    const { route } = this;
    const section = path == route.path ? route.label : undefined;

    return (
      <li>
        <Link
          to={path}
          aria-current={active ? 'page' : undefined}
          _item
          _here={active}
          _other={!active}>
          {label ?? section ?? path}
        </Link>
      </li>
    );
  }

  Group({ label, children }: Row) {
    return (
      <li>
        <details open>
          <summary>
            {label}
            <Chevron _arrow />
          </summary>
          {children}
        </details>
      </li>
    );
  }
}

style(Sidebar, ($) => ({
  _List: {
    _ul: { display: 'grid', gap: 1, listStyle: 'none', margin: 0, padding: 0 }
  },
  _Item: {
    _item: {
      display: 'block',
      padding: [6, 10],
      borderRadius: 7,
      color: $.soft,
      textDecoration: 'none'
    },
    _here: {
      current: true,
      background: `color-mix(in oklab, ${$.accent} 12%, transparent)`
    },
    _other: { ':hover': { color: $.ink, background: $.fill } }
  },
  _Group: {
    _details: { ':not([open])': { _arrow: { transform: 'rotate(-90deg)' } } },
    _summary: {
      row: true,
      justifyContent: 'space-between',
      marginTop: 20,
      padding: [6, 10],
      color: $.ink,
      fontWeight: 600
    },
    _arrow: { color: $.soft, transition: { transform: 150 } }
  }
}));

type Declared = {
  to?: string;
  label?: string;
  none?: boolean;
  redirect?: unknown;
  children?: Component.Node;
  meta?: { description?: string };
};
type Page = { path: string; label: string; about?: string };

/** Each page a route tree declares, first to last - those `NavLinks` lists. */
function pagesOf(
  children: Component.Node,
  base: string,
  section?: string
): Page[] {
  return childrenOf(children)
    .filter(isElement)
    .flatMap((node) => {
      const {
        to = '',
        none,
        redirect,
        meta,
        children,
        ...declared
      } = propsOf(node) as Declared;
      const path = to ? `${base}/${to}` : base;
      const label = declared.label ?? (to ? undefined : section);
      const inner = childrenOf(children);

      if (none || typeof redirect == 'string' || to.includes(':')) return [];
      if (inner.length) return pagesOf(inner, path.replace(/\/\*$/, ''), label);
      if (to.includes('*')) return [];

      return [{ path, label: label ?? path, about: meta?.description }];
    });
}

/** Links to the pages before and after this one. */
export function Pager() {
  const { children, label, path, router } = Route.get() as Route & {
    children?: Component.Node;
  };
  const pages = pagesOf(children, trim(path).replace(/^\/$/, ''), label);
  const at = pages.findIndex((page) => (page.path || '/') == trim(router.path));
  const [before, after] = at < 0 ? [] : [pages[at - 1], pages[at + 1]];

  if (!before && !after) return null;

  return (
    <nav aria-label="Previous and next page">
      {before && (
        <Link to={before.path || '/'} _link>
          <small>Previous</small>
          <strong>{before.label}</strong>
          {before.about && <span>{before.about}</span>}
        </Link>
      )}
      {after && (
        <Link to={after.path} _link _after>
          <small>Next</small>
          <strong>{after.label}</strong>
          {after.about && <span>{after.about}</span>}
        </Link>
      )}
    </nav>
  );
}

style(Pager, ($) => ({
  _nav: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: 16,
    marginTop: 48,
    aside: true,
    $narrow: { gridTemplateColumns: '1fr' }
  },
  _link: {
    display: 'grid',
    gap: 4,
    minWidth: 0,
    padding: 16,
    color: $.ink,
    textDecoration: 'none',
    edge: true,
    borderRadius: $.radius,
    ':hover': { background: $.fill }
  },
  _after: { gridColumnEnd: -1, textAlign: 'end' },
  _small: { fontSize: '0.75rem', color: $.soft },
  _strong: { fontWeight: 500 },
  _span: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    color: $.soft
  }
}));

/** Headings of the page shown, the one being read marked. */
export class Toc extends Component {
  entries: Entry[] = [];
  reading = '';

  protected new() {
    this.get(({ entries }) => {
      const mark = () => {
        const past = entries.filter(({ id }) => {
          const { top = Infinity } =
            document.getElementById(id)?.getBoundingClientRect() ?? {};
          return top < 140;
        });

        this.reading = (past.at(-1) ?? entries[0])?.id;
      };

      const frame = requestAnimationFrame(mark);

      addEventListener('scroll', mark, { passive: true });
      return () => {
        cancelAnimationFrame(frame);
        removeEventListener('scroll', mark);
      };
    });
  }

  render() {
    const { entries, reading } = this;

    return entries.map(({ id, title, depth }) => (
      <a
        key={id}
        href={`#${id}`}
        aria-current={id == reading ? 'true' : undefined}
        _deep={depth > 2}
        _here={id == reading}>
        {title}
      </a>
    ));
  }
}

style(Toc, ($) => ({
  _a: {
    display: 'block',
    padding: [4, 0],
    color: $.soft,
    textDecoration: 'none',
    overflowWrap: 'anywhere',
    ':hover': { color: $.ink }
  },
  _deep: { paddingInlineStart: 14 },
  _here: { current: true }
}));

/** What a `details` folds open, closed by following a link in it. */
export function Fold({
  label,
  children
}: {
  label: string;
  children?: Component.Node;
}) {
  const follow = ({
    currentTarget,
    target
  }: {
    currentTarget: HTMLElement;
    target: EventTarget | null;
  }) => {
    if ((target as Element).closest('a'))
      currentTarget.closest('details')!.open = false;
  };

  return (
    <details>
      <summary>
        {label}
        <Chevron _arrow />
      </summary>
      <div onClick={follow} _body>
        {children}
      </div>
    </details>
  );
}

style(Fold, ($) => ({
  background: $.paper,
  edge: 'Bottom',
  ':is([open])': { _arrow: { transform: 'rotate(180deg)' } },
  _summary: {
    row: 6,
    height: 40,
    padding: [0, 24],
    color: $.soft,
    $narrow: { paddingInline: 16 }
  },
  _arrow: { transition: { transform: 150 } },
  _body: {
    maxHeight: '50vh',
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    padding: [4, 24, 16],
    $narrow: { paddingInline: 16 }
  }
}));
