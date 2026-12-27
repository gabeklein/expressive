import { Link, Redirect, Route } from '@expressive/dev';
import type { Component } from '@expressive/mvc';

import { CodeLabel } from '../code-label';
import { GROUPS, LANDING } from '../examples';
import { Icon } from '../icon';
import { fade, style } from '../style';

export default class Examples extends Route {
  /** Whether the list is beside the example, where there is room. */
  docked = true;
  /** Whether it is over the example, where there isn't. */
  drawn = false;
  /** Groups by whether they were left open. The first starts so, to show what can be made. */
  open: Record<string, boolean> = { [GROUPS[0].slug]: true };

  protected new() {
    this.get(({ router }) =>
      router.get(({ path }) => {
        const [, , group] = path.split('/');

        this.drawn = false;
        if (group) this.toggle(group, true);
      })
    );
    this.get(({ drawn }) => {
      if (!drawn) return;

      const close = ({ key }: KeyboardEvent) => {
        if (key == 'Escape') this.drawn = false;
      };

      const wide = matchMedia('(min-width: 1280px)');
      const dock = () => (this.drawn = false);

      addEventListener('keydown', close);
      wide.addEventListener('change', dock);

      return () => {
        removeEventListener('keydown', close);
        wide.removeEventListener('change', dock);
      };
    });
  }

  toggle(group: string, open = !this.open[group]) {
    this.open = { ...this.open, [group]: open };
  }

  show() {
    this.docked = this.drawn = true;
  }

  protected Layout({ children }: { children?: Component.Node }) {
    const { docked, drawn, is } = this;

    return (
      <main>
        <button
          _behind
          _over={drawn}
          type="button"
          aria-label="Close examples navigation"
          tabIndex={drawn ? 0 : -1}
          onClick={() => (is.drawn = false)}
        />
        <aside _drawn={drawn} _docked={docked}>
          <div _head>
            Examples
            <button
              _hide
              type="button"
              aria-label="Collapse examples navigation"
              onClick={() => (is.docked = false)}>
              <Icon of="hide" />
            </button>
          </div>
          <nav aria-label="Examples">
            {GROUPS.map(({ slug }) => (
              <Group key={slug} slug={slug} />
            ))}
          </nav>
        </aside>
        {children}
      </main>
    );
  }

  protected Index(): Component.Node {
    throw new Redirect(`/examples/${LANDING}`);
  }
}

style(Examples, ($) => ({
  _Layout: {
    _main: {
      display: 'flex',
      gap: 24,
      position: 'relative',
      height: 'calc(100dvh - 56px)',
      maxWidth: 1400,
      margin: [0, 'auto'],
      padding: 24,
      overflow: 'hidden'
    },
    _behind: {
      position: 'absolute',
      inset: 24,
      zIndex: 20,
      borderRadius: 8,
      pointerEvents: 'none',
      transition: { background: 150 },
      $xl: { display: 'none' }
    },
    _over: {
      pointerEvents: 'auto',
      background: 'light-dark(rgb(0 0 0 / 0.15), rgb(0 0 0 / 0.5))'
    },
    _aside: {
      display: 'flex',
      flexDirection: 'column',
      position: 'absolute',
      top: 24,
      bottom: 24,
      left: 24,
      zIndex: 30,
      width: 256,
      padding: 20,
      visibility: 'hidden',
      background: $.paper,
      edge: true,
      borderRadius: 8,
      transform: 'translateX(calc(-100% - 24px))',
      transition:
        'transform 220ms cubic-bezier(0.32, 0.72, 0, 1), visibility 220ms',
      $still: { transition: 'none' },
      $xl: {
        display: 'none',
        position: 'static',
        flex: 'none',
        width: 160,
        padding: 0,
        visibility: 'visible',
        background: 'none',
        border: 'none',
        transform: 'none',
        transition: 'none'
      }
    },
    _drawn: {
      visibility: 'visible',
      transform: 'none',
      boxShadow: '0 25px 50px -12px rgb(0 0 0 / 0.25)',
      $xl: { boxShadow: 'none' }
    },
    _docked: { $xl: { display: 'flex' } },
    _head: {
      display: 'none',
      marginBottom: 16,
      fontSize: '0.875rem',
      fontWeight: 600,
      $xl: { row: true, justifyContent: 'space-between' }
    },
    _hide: {
      display: 'grid',
      placeItems: 'center',
      width: 32,
      height: 32,
      color: $.soft,
      borderRadius: 6,
      ':hover': { color: $.ink, background: $.fill }
    },
    _nav: {
      display: 'flex',
      flexDirection: 'column',
      gap: 20,
      flex: 1,
      minHeight: 0,
      paddingBottom: '50vh',
      overflowY: 'auto'
    }
  }
}));

function Group({ slug }: { slug: string }) {
  const { open, router, toggle } = Examples.get();
  const { children = [], label } = GROUPS.find((group) => group.slug == slug)!;
  const shown = !!open[slug];
  const path = router.path.replace(/\/$/, '');

  return (
    <div>
      <button type="button" aria-expanded={shown} onClick={() => toggle(slug)}>
        <span _arrow _down={shown}>
          <Icon of="right" size={14} />
        </span>
        {label}
      </button>
      <div _fold _shown={shown}>
        <div _list>
          {children.map((example) => {
            const to = `/examples/${example.path}`;

            return (
              <Link
                _link
                _here={path == to}
                aria-current={path == to ? 'page' : undefined}
                key={example.slug}
                to={to}>
                <CodeLabel>{example.label}</CodeLabel>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}

style(Group, ($) => ({
  _button: {
    row: 6,
    marginBottom: 6,
    fontSize: '0.75rem',
    fontWeight: 600,
    lineHeight: '16px',
    letterSpacing: '0.1em',
    textTransform: 'uppercase',
    whiteSpace: 'nowrap',
    color: $.soft,
    ':hover': { color: $.ink }
  },
  _arrow: {
    display: 'grid',
    marginLeft: 3,
    transition: { transform: 150 },
    $still: { transition: 'none' }
  },
  _down: { transform: 'rotate(90deg)' },
  _fold: {
    display: 'grid',
    gridTemplateRows: '0fr',
    visibility: 'hidden',
    opacity: 0,
    transition: 'grid-template-rows 200ms, opacity 200ms, visibility 200ms',
    $still: { transition: 'none' }
  },
  _shown: { gridTemplateRows: '1fr', visibility: 'visible', opacity: 1 },
  _list: {
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
    minHeight: 0,
    marginLeft: 10,
    overflow: 'hidden',
    borderLeft: `1px solid ${$.line}`
  },
  _link: {
    padding: [6, 12],
    borderLeft: '2px solid transparent',
    borderRadius: [0, 4, 4, 0],
    fontSize: '0.875rem',
    lineHeight: '20px',
    whiteSpace: 'nowrap',
    color: $.soft,
    ':hover': { color: $.ink, background: $.fill, borderLeftColor: $.soft }
  },
  _here: {
    color: $.accent,
    background: fade($.accent, 14),
    borderLeftColor: $.accent,
    ':hover': {
      color: $.accent,
      background: fade($.accent, 14),
      borderLeftColor: $.accent
    }
  }
}));
