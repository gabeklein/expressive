import { Component, ref } from '@expressive/mvc';
import { Link, NavLinks, Route } from '@expressive/web';

import { pages } from './pages';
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
    this.get(({ route }) => {
      if (route.router.navigating) return;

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

  Item({ path, active, label, children }: Row) {
    const { route } = this;
    const section = path == route.path ? route.label : undefined;

    return (
      <li>
        <Link
          _item
          _here={active}
          _other={!active}
          to={path}
          aria-current={active ? 'page' : undefined}>
          {label ?? section ?? path}
        </Link>
        {children}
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
      position: 'relative',
      '::before': {
        content: "''",
        position: 'absolute',
        inset: 0,
        borderRadius: 7,
        background: `color-mix(in oklab, ${$.accent} 12%, transparent)`,
        viewTransitionName: 'mdx-here'
      }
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

/** Links to the pages before and after this one. */
export function Pager() {
  const { router } = Route.get();
  const all = pages();
  const at = all.findIndex((page) => (page.path || '/') == trim(router.path));
  const [before, after] = at < 0 ? [] : [all[at - 1], all[at + 1]];

  if (!before && !after) return null;

  return (
    <nav aria-label="Previous and next page">
      {before && (
        <Link _link to={before.path || '/'}>
          <small>Previous</small>
          <strong>{before.label}</strong>
          {before.about && <span>{before.about}</span>}
        </Link>
      )}
      {after && (
        <Link _link _after to={after.path}>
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
        const line = this.line();
        const { scrollHeight } = document.documentElement;
        const ended = scrollY + innerHeight > scrollHeight - 2;
        const above = (limit: number) =>
          entries.filter(({ id }) => {
            const { top = Infinity } =
              document.getElementById(id)?.getBoundingClientRect() ?? {};
            return top < limit;
          });

        const followed =
          ended &&
          above(innerHeight).find(
            ({ id }) => id == decodeURIComponent(location.hash.slice(1))
          );

        this.reading = (followed || above(line).at(-1))?.id ?? '';
      };

      const frame = requestAnimationFrame(mark);

      addEventListener('scroll', mark, { passive: true });
      addEventListener('hashchange', mark);
      return () => {
        cancelAnimationFrame(frame);
        removeEventListener('hashchange', mark);
        removeEventListener('scroll', mark);
      };
    });
  }

  /** How far down the screen a heading is being read. */
  protected line() {
    return 140;
  }

  protected List() {
    const { entries, reading } = this;
    const here = reading || entries[0]?.id;

    return entries.map(({ id, title, depth }) => (
      <a
        _deep={depth > 2}
        _here={id == here}
        key={id}
        href={`#${id}`}
        aria-current={id == here ? 'true' : undefined}>
        {title}
      </a>
    ));
  }

  render(): Component.Node {
    const { List } = this;

    return <List />;
  }
}

style(Toc, ($) => ({
  _List: {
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
  }
}));

/** Stands in for the heading of the section being read, as it passes under - and folds open to all of them. */
export class Bar extends Toc {
  fold = ref<HTMLDetailsElement>((details) => {
    const press = ({ target }: Event) => {
      if (!details.contains(target as Node)) details.open = false;
    };
    const escape = ({ key }: KeyboardEvent) => {
      if (key != 'Escape' || !details.open) return;
      if (details.contains(document.activeElement))
        details.querySelector('summary')!.focus();

      details.open = false;
    };
    const leave = ({ relatedTarget: to }: FocusEvent) => {
      if (to && !details.contains(to as Node)) details.open = false;
    };

    details.addEventListener('focusout', leave);
    addEventListener('pointerdown', press);
    addEventListener('keydown', escape);
    return () => {
      removeEventListener('pointerdown', press);
      removeEventListener('keydown', escape);
    };
  });

  /** Where a link leaves its heading, just below. */
  protected line() {
    const { current } = this.fold;

    return current ? current.getBoundingClientRect().bottom + 28 : 0;
  }

  render() {
    const { List, entries, reading } = this;
    const at = entries.findIndex(({ id }) => id == reading);
    const section = entries
      .slice(0, at + 1)
      .findLast(({ depth }) => depth == 2)?.title;

    const follow = ({ target }: { target: EventTarget | null }) => {
      if ((target as Element).closest('a')) this.fold.current!.open = false;
    };

    return (
      <details ref={this.fold}>
        <summary aria-label={section ? `On this page: ${section}` : undefined}>
          <span _label _section={!!section}>
            {section || 'On this page'}
          </span>
          <Chevron _arrow />
        </summary>
        <div _body onClick={follow}>
          <List />
        </div>
      </details>
    );
  }
}

style(Bar, ($) => ({
  _details: {
    position: 'relative',
    shelf: true,
    ':is([open])': { _arrow: { transform: 'rotate(180deg)' } }
  },
  _summary: {
    row: 12,
    justifyContent: 'space-between',
    boxSizing: 'border-box',
    height: 40,
    paddingInline: 'max(32px, calc(50% - 418px))',
    color: $.soft,
    $narrow: { paddingInline: 16 }
  },
  _label: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  },
  _section: { color: $.ink, fontWeight: 600 },
  _arrow: { flex: 'none', transition: { transform: 150 } },
  _body: {
    position: 'absolute',
    inset: ['100%', 0, 'auto'],
    zIndex: 1,
    maxHeight: '60vh',
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    padding: [8, 'max(32px, calc(50% - 418px))', 16],
    background: $.paper,
    edge: 'Bottom',
    boxShadow: '0 16px 24px -16px rgb(0 0 0 / 0.25)',
    $narrow: { paddingInline: 16 }
  }
}));

/** A button hiding the sidebar it is in, or bringing it back. Whether it is hidden shows as `data-folded`. */
export class Collapse extends Component {
  folded = false;

  render() {
    const { folded, is } = this;

    return (
      <button
        _toggle
        _folded={folded}
        type="button"
        aria-label={folded ? 'Show sidebar' : 'Hide sidebar'}
        aria-expanded={!folded}
        data-folded={folded || undefined}
        onClick={() => (is.folded = !folded)}>
        <svg
          viewBox="0 0 24 24"
          width={18}
          height={18}
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true">
          <path d="M4 5h16v14H4zM10 5v14" />
        </svg>
      </button>
    );
  }
}

style(Collapse, ($) => ({
  _toggle: {
    bare: true,
    display: 'grid',
    placeItems: 'center',
    flex: 'none',
    width: 32,
    height: 32,
    borderRadius: 8,
    color: $.soft,
    ':hover': { color: $.ink, background: $.fill }
  },
  _folded: {
    visibility: 'visible',
    position: 'fixed',
    top: 12,
    insetInlineStart: 12,
    zIndex: 2,
    background: $.paper,
    edge: true
  },
  $narrow: { _toggle: { display: 'none' } }
}));
