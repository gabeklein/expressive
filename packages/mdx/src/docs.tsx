import type { Component } from '@expressive/mvc';

import { Fold, Pager, Sidebar, Toc } from './nav';
import { Prose } from './prose';
import { style } from './theme';

/** Close the menu on Escape, and as another page shows. */
function closes(docs: Docs) {
  docs.get(() => {
    const escape = ({ key }: KeyboardEvent) => {
      if (key == 'Escape') docs.menu = false;
    };

    addEventListener('keydown', escape);
    return () => removeEventListener('keydown', escape);
  });

  docs.get(() =>
    docs.router.get(({ path: _page }) => {
      docs.menu = false;
    })
  );
}

/**
 * `Prose` with what makes it documentation: a sidebar of the section's pages, the page's contents,
 * and links to the pages before and after.
 *
 * Extend it and replace any piece - `Brand`, `Links`, `Nav`, `Foot`, `Contents`, `Pager`, `Article`, `Layout` and `Default` are methods.
 */
export class Docs extends Prose {
  /** The site's name, in its corner and after each page's title in the browser's tab. */
  site = '';
  /** Whether the sidebar shows on a screen without room for it. */
  menu = false;

  constructor(props?: any, ...rest: any[]) {
    super(props, ...rest, closes);
  }

  /** The site's name, atop the sidebar and the bar a small screen has instead. */
  protected Brand(): Component.Node {
    return <strong>{this.site}</strong>;
  }

  /** Between the brand and the pages - search, or links elsewhere. */
  protected Links(): Component.Node {
    return null;
  }

  /** The section's pages, listed in the sidebar. */
  protected Nav(): Component.Node {
    return <Sidebar />;
  }

  /** At the foot of the sidebar. */
  protected Foot(): Component.Node {
    return null;
  }

  /** The page's headings - beside it, or `over` it on a screen without room. */
  protected Contents({ over }: { over?: boolean }): Component.Node {
    const { toc } = this;

    if (!toc.length) return null;

    return (
      <nav aria-label="On this page">
        {over ? (
          <Fold label="On this page">
            <Toc entries={toc} />
          </Fold>
        ) : (
          <>
            <strong>On this page</strong>
            <Toc entries={toc} />
          </>
        )}
      </nav>
    );
  }

  /** Links to the pages before and after this one, below its content. */
  protected Pager(): Component.Node {
    return <Pager />;
  }

  protected Layout({
    children
  }: {
    children?: Component.Node;
  }): Component.Node {
    const {
      Article,
      Brand,
      Contents,
      Foot,
      Links,
      Nav,
      Pager,
      is,
      menu,
      page,
      site
    } = this;
    const { label, meta } = page;
    const name = 'label' in page ? label : 'Not found';

    return (
      <div _shell>
        <title>
          {[name, name != site && site].filter(Boolean).join(' - ')}
        </title>
        {meta?.description && (
          <meta name="description" content={meta.description} />
        )}
        <header>
          <Brand />
          <button
            type="button"
            aria-label="Menu"
            aria-expanded={menu}
            onClick={() => (is.menu = !menu)}>
            <svg
              viewBox="0 0 24 24"
              width={20}
              height={20}
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
        </header>
        {menu && <div _shade onClick={() => (is.menu = false)} />}
        <aside _side _shown={menu} aria-label="Docs">
          <div _panel>
            <Brand />
            <Links />
            <nav aria-label="Pages">
              <Nav />
            </nav>
            <Foot />
          </div>
        </aside>
        <main>
          <div _page>
            <Article>{children}</Article>
            <Pager />
          </div>
          <div _over>
            <Contents over />
          </div>
        </main>
        <div _beside>
          <Contents />
        </div>
      </div>
    );
  }

  protected Default(): Component.Node {
    const { h1: Title, p: Paragraph } = this;

    return (
      <>
        <Title>Page not found</Title>
        <Paragraph>There is no page here. Pick one from the menu.</Paragraph>
      </>
    );
  }
}

style(Docs, ($) => ({
  _Contents: {
    _strong: { display: 'block', marginBottom: 8, fontWeight: 600 }
  },
  _Layout: {
    _shell: {
      display: 'grid',
      gridTemplateColumns:
        'minmax(268px, 1fr) minmax(0, 1016px) minmax(268px, 1fr)',
      minHeight: '100vh',
      color: $.ink,
      background: $.paper,
      $medium: { $offset: '72px', gridTemplateColumns: '268px minmax(0, 1fr)' },
      $narrow: { $offset: '120px', display: 'block' }
    },
    _header: {
      display: 'none',
      $narrow: {
        row: true,
        justifyContent: 'space-between',
        position: 'sticky',
        top: 0,
        zIndex: 2,
        boxSizing: 'border-box',
        height: 56,
        padding: [0, 16],
        background: $.paper,
        edge: 'Bottom'
      }
    },
    _button: { bare: true, display: 'grid', padding: 6 },
    _shade: {
      display: 'none',
      $narrow: {
        display: 'block',
        position: 'fixed',
        inset: 0,
        zIndex: 3,
        background: 'rgb(0 0 0 / 0.4)'
      }
    },
    _side: {
      position: 'sticky',
      top: 0,
      height: '100vh',
      display: 'flex',
      justifyContent: 'end',
      background: $.raised,
      edge: 'InlineEnd',
      aside: true,
      $narrow: {
        display: 'none',
        position: 'fixed',
        inset: [0, 0, 0, 'auto'],
        zIndex: 4,
        height: '100dvh',
        width: 'min(85%, 380px)',
        borderInlineEnd: 0
      }
    },
    _shown: { $narrow: { display: 'flex' } },
    _panel: {
      display: 'flex',
      flexDirection: 'column',
      gap: 16,
      boxSizing: 'border-box',
      width: 268,
      padding: [16, 16, 8],
      $narrow: { width: '100%' },
      _nav: {
        flex: 1,
        minHeight: 0,
        scrollPaddingBlock: 24,
        overflowY: 'auto',
        overscrollBehavior: 'contain',
        scrollbarWidth: 'none'
      }
    },
    _main: {
      gridColumn: 2,
      display: 'flex',
      flexDirection: 'column',
      minWidth: 0
    },
    _page: {
      boxSizing: 'border-box',
      width: '100%',
      maxWidth: 900,
      marginInline: 'auto',
      padding: [48, 32, 24],
      $narrow: { padding: [24, 16] }
    },
    _over: {
      display: 'none',
      order: -1,
      position: 'sticky',
      top: 0,
      zIndex: 1,
      aside: true,
      $medium: { display: 'block' },
      $narrow: { top: 56 }
    },
    _beside: {
      gridColumn: 3,
      position: 'sticky',
      top: 0,
      boxSizing: 'border-box',
      width: 268,
      height: '100vh',
      padding: [48, 16, 8, 0],
      overflowY: 'auto',
      fontSize: '0.84rem',
      lineHeight: '20px',
      $medium: { display: 'none' }
    }
  }
}));
