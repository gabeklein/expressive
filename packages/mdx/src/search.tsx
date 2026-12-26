import { Component, ref } from '@expressive/mvc';
import { Link } from '@expressive/dev';

import type { Document } from './documents';
import { pages, type Page } from './pages';
import { style } from './theme';

interface Result {
  to: string;
  page: string;
  heading: string;
  text: string;
  score: number;
}

const excerpt = (text: string, term: string) => {
  const at = Math.max(0, text.toLowerCase().indexOf(term) - 40);

  return (at ? '…' : '') + text.slice(at, at + 130);
};

/** Passages holding every word of a query between themselves, their heading and their page's label - best first. */
function find(documents: Document[], listed: Page[], query: string): Result[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);

  if (!terms.length) return [];

  const results = listed.flatMap(({ path, label }) => {
    const { passages = [] } =
      documents.find((document) => document.path == (path || '/')) ?? {};

    return passages.flatMap(({ id, heading, text }): Result[] => {
      const [inLabel, inHeading, inText] = [label, heading, text].map(
        (field) => {
          const lower = field.toLowerCase();
          return terms.filter((term) => lower.includes(term));
        }
      );

      if (
        terms.some(
          (term) =>
            ![inLabel, inHeading, inText].some((found) => found.includes(term))
        )
      )
        return [];

      const score =
        inHeading.length * 3 + inText.length + (id ? 0 : inLabel.length * 4);

      return score
        ? [
            {
              to: id ? `${path}#${id}` : path || '/',
              page: label,
              heading,
              text: excerpt(text, terms[0]) || (id ? '' : label),
              score
            }
          ]
        : [];
    });
  });

  return results.sort((a, b) => b.score - a.score).slice(0, 10);
}

/**
 * A button, and the dialog it or ⌘K opens, to search the pages of the section it is in.
 *
 * `mdx()` builds what it searches, loaded on first use.
 */
export class Search extends Component {
  protected query = '';
  protected documents: Document[] = [];
  protected mac = true;
  protected dialog = ref<HTMLDialogElement>();

  constructor(props?: any, ...rest: any[]) {
    super(props, ...rest, (search: Search) => {
      search.get(() => {
        const keydown = (event: KeyboardEvent) => {
          if (event.key != 'k' || !(event.metaKey || event.ctrlKey)) return;

          event.preventDefault();
          search.open();
        };

        search.mac = /Mac|iP/.test(navigator.platform);
        addEventListener('keydown', keydown);
        return () => removeEventListener('keydown', keydown);
      });
    });
  }

  async open() {
    const { current } = this.dialog;

    if (!current!.open) current!.showModal();

    this.documents = (await import('virtual:expressive-mdx/documents')).default;
  }

  close() {
    this.query = '';
    this.dialog.current!.close();
  }

  /** Arrow keys move through the results, and Enter opens the first from the field. Escape goes no further than the dialog. */
  protected press(event: KeyboardEvent) {
    const { key, target } = event;

    if (key == 'Escape') event.stopPropagation();

    const stops = [
      ...this.dialog.current!.querySelectorAll<HTMLElement>('input, li a')
    ];
    const at = stops.indexOf(target as HTMLElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1 }[key];

    if (at < 0 || (next === undefined && (at || key != 'Enter'))) return;

    event.preventDefault();
    next === undefined ? stops[1]?.click() : stops[next]?.focus();
  }

  render() {
    const { close, dialog, documents, is, mac, open, press, query } = this;
    const results = find(documents, pages(), query);
    const found = [...new Set(results.map((result) => result.page))];

    return (
      <>
        <button _open type="button" onClick={open} aria-label="Search">
          <Glass size={16} />
          <span>Search</span>
          <kbd>{mac ? '⌘' : 'Ctrl'}</kbd>
          <kbd>K</kbd>
        </button>
        <dialog
          ref={dialog}
          aria-label="Search"
          onKeyDown={press}
          onClose={() => (is.query = '')}
          onClick={(event) => event.target === event.currentTarget && close()}>
          <label>
            <Glass size={20} />
            <input
              type="search"
              aria-label="Search the pages"
              placeholder="Search"
              value={query}
              onInput={(event) => (is.query = event.currentTarget.value)}
            />
            <button _esc type="button" onClick={close}>
              ESC
            </button>
          </label>
          {query && (
            <ul
              onClick={(event) =>
                (event.target as Element).closest('a') && close()
              }>
              {found.map((page) => (
                <li key={page}>
                  <strong>{page}</strong>
                  {results
                    .filter((result) => result.page == page)
                    .map(({ to, heading, text }) => (
                      <Link _result key={to} to={to}>
                        {heading && <b># {heading}</b>}
                        <span _text>{text}</span>
                      </Link>
                    ))}
                </li>
              ))}
              {!found.length && <li _empty>No results found</li>}
            </ul>
          )}
        </dialog>
      </>
    );
  }
}

function Glass({ size }: { size: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </svg>
  );
}

style(Search, ($) => ({
  _open: {
    bare: true,
    row: 4,
    flex: 1,
    boxSizing: 'border-box',
    width: '100%',
    height: 36,
    padding: [6, 6, 6, 8],
    color: $.soft,
    background: $.fill,
    edge: true,
    borderRadius: 8,
    ':hover': { color: $.ink }
  },
  _span: { flex: 1, textAlign: 'start', paddingInlineStart: 4 },
  _kbd: {
    font: 'inherit',
    minWidth: 8,
    textAlign: 'center',
    padding: [0, 6],
    background: $.paper,
    edge: true,
    borderRadius: 6
  },
  _dialog: {
    visibility: 'visible',
    width: 'min(640px, 94vw)',
    margin: ['min(200px, 12vh)', 'auto', 'auto'],
    padding: 0,
    color: $.ink,
    background: $.paper,
    edge: true,
    borderRadius: $.radius,
    boxShadow: '0 20px 40px rgb(0 0 0 / 0.25)',
    '::backdrop': {
      background: 'rgb(0 0 0 / 0.3)',
      backdropFilter: 'blur(4px)'
    }
  },
  _label: { row: 8, padding: 12, color: $.soft },
  _input: {
    flex: 1,
    minWidth: 0,
    padding: 0,
    font: 'inherit',
    fontSize: '1.125rem',
    color: $.ink,
    background: 'none',
    border: 0,
    outline: 'none',
    '::-webkit-search-cancel-button': { display: 'none' }
  },
  _esc: {
    bare: true,
    padding: [5, 8],
    fontFamily: $.mono,
    fontSize: '0.7rem',
    edge: true,
    borderRadius: 6
  },
  _ul: {
    listStyle: 'none',
    margin: 0,
    padding: 6,
    maxHeight: 'min(460px, 60vh)',
    overflowY: 'auto',
    edge: 'Top',
    fontSize: '0.875rem',
    lineHeight: '20px'
  },
  _strong: { display: 'block', padding: [8, 10, 4], fontWeight: 500 },
  _b: { fontWeight: 500 },
  _result: {
    display: 'grid',
    gap: 2,
    marginInlineStart: 12,
    padding: [7, 12],
    color: 'inherit',
    textDecoration: 'none',
    edge: 'InlineStart',
    ':hover, :focus-visible': {
      background: `color-mix(in oklab, ${$.accent} 12%, transparent)`,
      outline: 'none'
    }
  },
  _text: { padding: 0, color: $.soft },
  _empty: { padding: [36, 0], textAlign: 'center', color: $.soft }
}));
