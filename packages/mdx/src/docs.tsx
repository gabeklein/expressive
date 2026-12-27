import type { Component } from '@expressive/mvc';

import { Permalink } from './elements';
import { sourceOf, type Mdx } from './mdx';
import { Collapse, Fold, Pager, Sidebar, Toc } from './nav';
import { Prose } from './prose';
import { ThemeToggle } from './scheme';
import { Search } from './search';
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

/** A heading that stays in view through its section where there is room, its `id` where the section starts. */
function Section({ id, children }: { id?: string; children?: Component.Node }) {
  return (
    <>
      <span id={id} />
      <h2>
        <Permalink id={id}>{children}</Permalink>
      </h2>
    </>
  );
}

style(Section, ($) => ({
  _span: {
    display: 'block',
    height: 0,
    marginTop: 52,
    $medium: { scrollMarginTop: $.offset }
  },
  _h2: {
    heading: '1.5rem',
    position: 'sticky',
    top: 0,
    zIndex: 1,
    margin: [0, 0, 12],
    padding: [12, 0],
    background: $.paper,
    $medium: { position: 'static' }
  },
  $wide: {
    _h2: {
      marginInline: -16,
      paddingInline: 16,
      '::before': {
        content: "''",
        position: 'absolute',
        inset: ['100%', 0, 'auto'],
        height: 28,
        background: `linear-gradient(${$.paper} 8px, transparent)`,
        pointerEvents: 'none'
      },
      '::after': {
        content: "''",
        position: 'absolute',
        inset: ['auto', 10, 0],
        height: 2,
        borderRadius: 2,
        background: $.line
      }
    }
  }
}));

function Edit() {
  const { edit, is, toc: _page } = Docs.get();
  const file = sourceOf(is);

  return edit && file ? (
    <a href={encodeURI(`${edit}/${file}`)} target="_blank" rel="noreferrer">
      Edit this page
    </a>
  ) : null;
}

style(Edit, ($) => ({
  display: 'inline-block',
  marginTop: 48,
  aside: true,
  color: $.soft,
  textUnderlineOffset: '3.5px',
  ':hover': { color: $.ink }
}));

/**
 * `Prose` with what makes it documentation: a sidebar of the section's pages, the page's contents,
 * links to the pages before and after, search and a switch between light and dark.
 *
 * Extend it and replace any piece - `Brand`, `Links`, `Nav`, `Foot`, `Contents`, `Pager`, `Article`, `Layout` and `Default` are methods.
 */
export class Docs extends Prose {
  /** The site's name, in its corner and after each page's title in the browser's tab. */
  site = '';
  /**
   * Where the project's files are edited, for a link below each page - a page's own path is added.
   *
   * `"https://github.com/acme/site/edit/main"`, for one. Without it there is no link.
   */
  edit = '';
  /** Whether the sidebar shows on a screen without room for it. */
  menu = false;

  h2: Mdx.Element = Section;

  constructor(props?: any, ...rest: any[]) {
    super(props, ...rest, closes);
  }

  /** The site's name, atop the sidebar and the bar a small screen has instead. */
  protected Brand() {
    return <strong>{this.site}</strong>;
  }

  /** Between the brand and the pages - `Search` and a `ThemeToggle`, unless replaced. */
  protected Links() {
    return (
      <div _tools>
        <Search />
        <ThemeToggle />
      </div>
    );
  }

  /** The section's pages, listed in the sidebar. */
  protected Nav() {
    return <Sidebar />;
  }

  /** At the foot of the sidebar. */
  protected Foot(): Component.Node {
    return null;
  }

  /** The page's headings - beside it, or `over` it on a screen without room. */
  protected Contents({ over }: { over?: boolean }) {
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
            <div _entries>
              <Toc entries={toc} />
            </div>
          </>
        )}
      </nav>
    );
  }

  /** Links to the pages before and after this one, below its content. */
  protected Pager() {
    return <Pager />;
  }

  protected Layout({ children }: { children?: Component.Node }) {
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
            <div _top>
              <Brand />
              <Collapse />
            </div>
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
            <Edit />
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

  protected Default() {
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
    _strong: { display: 'block', marginBottom: 8, fontWeight: 600 },
    _entries: { viewTransitionName: 'mdx-entries' }
  },
  _Links: { _tools: { row: 8 } },
  _Layout: {
    _shell: {
      '--mdx-side': '268px',
      $offset: '84px',
      display: 'grid',
      gridTemplateColumns:
        'minmax(var(--mdx-side), 1fr) minmax(0, 1016px) minmax(268px, 1fr)',
      minHeight: '100vh',
      color: $.ink,
      background: $.paper,
      $medium: {
        $offset: '124px',
        gridTemplateColumns: 'var(--mdx-side) minmax(0, 1fr)'
      },
      $narrow: { $offset: '120px', display: 'block' },
      $roomy: {
        ':has([data-folded])': {
          '--mdx-side': '56px',
          _side: {
            visibility: 'hidden',
            borderColor: 'transparent',
            background: 'none'
          }
        }
      }
    },
    _header: {
      display: 'none',
      viewTransitionName: 'mdx-header',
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
      viewTransitionName: 'mdx-side',
      position: 'sticky',
      top: 0,
      height: '100vh',
      display: 'flex',
      justifyContent: 'end',
      background: $.raised,
      edge: 'InlineEnd',
      aside: true,
      $narrow: {
        visibility: 'hidden',
        position: 'fixed',
        inset: [0, 0, 0, 'auto'],
        zIndex: 4,
        height: '100dvh',
        width: 'min(85%, 380px)',
        borderInlineEnd: 0
      }
    },
    _shown: { $narrow: { visibility: 'visible' } },
    _top: { row: true, justifyContent: 'space-between', minHeight: 32 },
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
      viewTransitionName: 'mdx-over',
      order: -1,
      position: 'sticky',
      top: 0,
      zIndex: 2,
      aside: true,
      $medium: { display: 'block' },
      $narrow: { top: 56 }
    },
    _beside: {
      viewTransitionName: 'mdx-toc',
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
