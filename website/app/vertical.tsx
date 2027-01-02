import { Docs } from '@expressive/mdx';
import { Component, ref } from '@expressive/mvc';

import { Compare } from './compare';
import { Playground } from './playground';
import { framing } from './sections';
import { fade, style } from './style';
import './vertical.css';

/** A section of the site: its `Index` is a home page of its own, and the rest are its docs, below the site's header. */
export class Vertical extends Docs {
  label = 'Overview';
  edit = 'https://github.com/gabeklein/expressive/edit/main/website';

  /** Comes in as the pages do, unless it is where the visit starts. */
  protected landing = ref<HTMLElement>((element) => {
    if (
      element &&
      this.router.navigating &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      element.animate(
        { opacity: [0, 1], transform: ['translateX(-8px)', 'none'] },
        { duration: 200, easing: 'cubic-bezier(0, 0, 0.2, 1)' }
      );
  });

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
    const { Frame, Index, Nav, children, home, landing, router } = this;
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
            <div _landing ref={landing}>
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

/** A home page, and the pages over its near side where the docs have them. */
style(Vertical, ($) => ({
  _home: {
    $xl: {
      display: 'grid',
      gridTemplateColumns: 'minmax(268px, 1fr) minmax(0, 1016px) minmax(0, 1fr)',
      /** Clear at the top, toward the page, for the light behind. It scrolls along, so nothing further down shows. */
      '::before': {
        content: "''",
        gridArea: '1 / 1',
        zIndex: 1,
        background: [
          `linear-gradient(${fade($.paper, 0)} 120px, ${$.paper} 400px)`,
          `linear-gradient(to right, ${fade($.paper, 60)}, ${fade($.paper, 0)})`
        ].join()
      }
    }
  },
  _aside: {
    display: 'none',
    $xl: {
      gridArea: '1 / 1',
      zIndex: 1,
      display: 'flex',
      justifyContent: 'end',
      position: 'sticky',
      top: 56,
      height: 'calc(100vh - 56px)',
      overflowY: 'auto',
      viewTransitionName: 'mdx-side',
      scrollbarWidth: 'none',
      fontSize: '0.875rem',
      lineHeight: '20px'
    }
  },
  _nav: { width: 268, padding: [42, 16, 48] },
  _landing: {
    minWidth: 0,
    $xl: {
      gridArea: '1 / 1 / auto / -1',
      /** What of it the pages cover. */
      '--side': 'max(268px, (100% - 1016px) / 2)'
    }
  }
}));
