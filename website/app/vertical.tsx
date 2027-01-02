import { Docs } from '@expressive/mdx';
import { Component } from '@expressive/mvc';

import { Compare } from './compare';
import { Playground } from './playground';
import { framing } from './sections';
import { style } from './style';
import './vertical.css';

/** A section of the site: its `Index` is a home page of its own, and the rest are its docs, below the site's header. */
export class Vertical extends Docs {
  label = 'Overview';
  edit = 'https://github.com/gabeklein/expressive/edit/main/website';

  /** The page last settled on is the home page. */
  protected home = false;

  Compare = Compare;
  Playground = Playground;

  /** While the pages are open over an article, only they and the button to close them take focus. */
  protected new() {
    this.get(() =>
      this.router.get(({ navigating, path }) => {
        if (!navigating) this.home = !framing(path);
      })
    );

    this.get(({ menu }) => {
      if (!menu) return;

      const find = (selector: string) =>
        document.querySelector<HTMLElement>(`#docs > div > ${selector}`)!;

      const pages = find('aside');
      const article = find('main');
      const wide = matchMedia('(min-width: 768px)');
      const close = () => (this.menu = false);
      const leave = ({ target }: Event) => {
        if (!(target as Element).closest('#docs')) close();
      };

      const shown = requestAnimationFrame(() =>
        pages.querySelector<HTMLElement>('[aria-current]')?.focus()
      );

      article.inert = true;
      wide.addEventListener('change', close);
      addEventListener('focusin', leave);
      addEventListener('pointerdown', leave);

      return () => {
        cancelAnimationFrame(shown);
        article.inert = false;
        wide.removeEventListener('change', close);
        removeEventListener('focusin', leave);
        removeEventListener('pointerdown', leave);

        if (pages.contains(document.activeElement))
          find('header button').focus();
      };
    });
  }

  protected Brand() {
    return null;
  }

  protected Links() {
    return null;
  }

  Index(): Component.Node {
    return null;
  }

  render(): Component.Node {
    const { Frame, Index, Nav, children, home, router } = this;
    const docs = !!framing(router.path);
    /** Still there until the page it leads to has loaded. */
    const leaving = docs && home && router.navigating;

    return (
      <>
        {(leaving || !docs) && (
          <div _home>
            <aside aria-label="Pages">
              <nav>
                <Nav />
              </nav>
            </aside>
            <div _landing>
              <Index />
            </div>
          </div>
        )}
        {docs && (
          <div id="docs" hidden={leaving}>
            <Component>
              <Frame>{children}</Frame>
            </Component>
          </div>
        )}
      </>
    );
  }
}

/** A home page beside the pages, each where the docs have it. */
style(Vertical, ($) => ({
  _home: {
    $xl: {
      display: 'grid',
      gridTemplateColumns: 'minmax(268px, 1fr) minmax(0, 1016px) minmax(0, 1fr)'
    }
  },
  _aside: {
    display: 'none',
    $xl: {
      display: 'flex',
      justifyContent: 'end',
      position: 'sticky',
      top: 56,
      height: 'calc(100vh - 56px)',
      overflowY: 'auto',
      viewTransitionName: 'mdx-side',
      scrollbarWidth: 'none',
      fontSize: '0.875rem'
    }
  },
  _nav: { width: 268, padding: [42, 16, 48] },
  _landing: { minWidth: 0, $xl: { gridColumn: '2 / span 2' } }
}));
