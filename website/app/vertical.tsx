import { Link, NavLinks } from '@expressive/web';
import { ref, type Component } from '@expressive/mvc';
import { Docs, Search, ThemeToggle } from '@expressive/mdx';

import { Community } from './community';
import { Compare } from './compare';
import { Brand } from './header';
import { Playground } from './playground';
import { framing } from './sections';
import { fade, style } from './style';
import { Switcher } from './switcher';

/** A section of the site: its `Index` is a landing page under a bar of its pages, and the rest are its docs. */
export class Vertical extends Docs {
  label = 'Overview';
  site = 'Expressive MVC';
  edit = 'https://github.com/gabeklein/expressive/edit/main/website';

  Compare = Compare;
  Playground = Playground;

  protected Brand() {
    return (
      <>
        <Brand name="Expressive" />
        <div _theme>
          <ThemeToggle />
        </div>
      </>
    );
  }

  protected Links() {
    return (
      <>
        <div>
          <Search />
        </div>
        <Switcher />
      </>
    );
  }

  protected Foot() {
    return (
      <div _community>
        <Community _link />
      </div>
    );
  }

  Index(): Component.Node {
    return null;
  }

  render(): Component.Node {
    if (framing(this.router.path))
      return <this.Layout>{this.children}</this.Layout>;

    return (
      <>
        <Bar />
        <this.Index />
      </>
    );
  }
}

style(Vertical, ($) => ({
  _Foot: {
    _community: {
      display: 'grid',
      gap: 2,
      marginTop: 4,
      paddingTop: 8,
      edge: 'Top'
    },
    _link: {
      padding: [6, 10],
      color: $.soft,
      borderRadius: 8,
      ':hover': { color: $.ink, background: $.fill }
    }
  },
  _Links: { _div: { display: 'flex' } },
  _Brand: { _theme: { marginInlineStart: 'auto' } }
}));

/** The section's pages in a line below the header, a folder of them in a menu. */
class Bar extends NavLinks {
  root = ref<HTMLElement>((root) => {
    const opened = () => root.querySelector<HTMLDetailsElement>('[open]');

    const outside = ({ target }: Event) => {
      const menu = opened();

      if (menu && !menu.contains(target as Node)) menu.open = false;
    };

    const escape = ({ key }: KeyboardEvent) => {
      const menu = key == 'Escape' && opened();

      if (!menu) return;

      menu.open = false;
      menu.querySelector('summary')!.focus();
    };

    addEventListener('pointerdown', outside);
    addEventListener('focusin', outside);
    root.addEventListener('keydown', escape);

    return () => {
      removeEventListener('pointerdown', outside);
      removeEventListener('focusin', outside);
      root.removeEventListener('keydown', escape);
    };
  });

  List({ children }: { children?: Component.Node }) {
    return <ul>{children}</ul>;
  }

  Item({ path, active, label }: Parameters<NavLinks['Item']>[0]) {
    return (
      <li>
        <Link
          _item
          _here={active}
          aria-current={active ? 'page' : undefined}
          to={path}>
          {label ?? 'Overview'}
        </Link>
      </li>
    );
  }

  Group({ label, children }: Parameters<NavLinks['Group']>[0]) {
    return (
      <li>
        <details name="section">
          <summary _item>{label}</summary>
          <div _menu>{children}</div>
        </details>
      </li>
    );
  }

  render() {
    return (
      <nav aria-label="Section" ref={this.root}>
        {super.render()}
      </nav>
    );
  }
}

style(Bar, ($) => ({
  _nav: {
    position: 'relative',
    zIndex: 30,
    padding: [0, 8],
    fontSize: '0.875rem',
    background: fade($.paper, 80),
    backdropFilter: 'blur(16px)',
    edge: 'Bottom',
    $md: { position: 'sticky', top: 56 }
  },
  _List: {
    _ul: {
      display: 'flex',
      flexFlow: 'var(--list, row wrap)',
      margin: 0,
      padding: 0,
      listStyle: 'none'
    }
  },
  _Item: {
    _item: {
      display: 'block',
      padding: [10, 8],
      color: $.soft,
      ':hover': { color: $.ink }
    },
    _here: { color: $.ink, boxShadow: `inset 0 -2px ${$.accent}` }
  },
  _Group: {
    _details: { position: 'relative' },
    _menu: {
      '--list': 'column',
      position: 'absolute',
      top: '100%',
      left: 0,
      width: 'max-content',
      maxHeight: '60vh',
      overflowY: 'auto',
      padding: 6,
      background: $.paper,
      edge: true,
      borderRadius: 10,
      boxShadow: '0 12px 24px rgb(0 0 0 / 0.1)'
    },
    _item: {
      padding: [10, 8],
      color: $.soft,
      cursor: 'pointer',
      ':hover': { color: $.ink }
    }
  }
}));
