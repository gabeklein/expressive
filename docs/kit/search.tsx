import { Component, ref } from "@expressive/mvc";
import { Link } from "@expressive/dev";

import type { Document } from "./search.vite";
import { Icons } from "./icons";
import { style } from "./style";

interface Result {
  to: string;
  page: string;
  heading: string;
  text: string;
  score: number;
}

const excerpt = (text: string, term: string) => {
  const at = Math.max(0, text.toLowerCase().indexOf(term) - 40);

  return (at ? "…" : "") + text.slice(at, at + 130);
};

function find(documents: Document[], query: string): Result[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);

  if (!terms.length) return [];

  const results = documents.flatMap(({ path, title, passages }) =>
    passages.flatMap(({ id, heading, text }): Result[] => {
      const [inTitle, inHeading, inText] = [title, heading, text].map(field => {
        const lower = field.toLowerCase();
        return terms.filter(term => lower.includes(term));
      });

      if (terms.some(term => ![inTitle, inHeading, inText].some(found => found.includes(term)))) return [];

      const score = inHeading.length * 3 + inText.length + (id ? 0 : inTitle.length * 4);

      return score ? [{ to: id ? `${path}#${id}` : path, page: title, heading, text: excerpt(text, terms[0]), score }] : [];
    }),
  );

  return results.sort((a, b) => b.score - a.score).slice(0, 10);
}

/** A button, and the dialog it or ⌘K opens. The text it searches loads on first use. */
export class Search extends Component {
  query = "";
  documents: Document[] = [];
  dialog = ref<HTMLDialogElement>();

  protected new() {
    this.get(() => {
      const keydown = (event: KeyboardEvent) => {
        if (event.key != "k" || !(event.metaKey || event.ctrlKey)) return;

        event.preventDefault();
        this.open();
      };

      addEventListener("keydown", keydown);
      return () => removeEventListener("keydown", keydown);
    });
  }

  async open() {
    this.dialog.current?.showModal();
    this.documents = (await import("virtual:docs-search")).default;
  }

  close() {
    this.query = "";
    this.dialog.current?.close();
  }

  /** Enter opens the first result. */
  enter(event: KeyboardEvent) {
    if (event.key == "Enter") this.dialog.current?.querySelector<HTMLElement>("li a")?.click();
  }

  render() {
    const { close, dialog, documents, enter, is, open, query } = this;
    const results = find(documents, query);
    const pages = [...new Set(results.map(result => result.page))];

    return (
      <>
        <button type="button" onClick={open} aria-label="Search" _open><Icons.Search /><span>Search</span><kbd>⌘</kbd><kbd>K</kbd></button>
        <dialog ref={dialog} aria-label="Search" onClick={event => event.target === event.currentTarget && close()} _dialog>
          <label>
            <Icons.Search size={20} />
            <input type="search" aria-label="Search the docs" placeholder="Search" value={query} onKeyDown={enter} onInput={event => (is.query = event.currentTarget.value)} />
            <button type="button" onClick={close} _esc>ESC</button>
          </label>
          {query && (
            <ul onClick={event => (event.target as Element).closest("a") && close()}>
              {pages.map(page => (
                <li key={page}>
                  <strong>{page}</strong>
                  {results.filter(result => result.page == page).map(({ to, heading, text }) => (
                    <Link key={to} to={to} _result>{heading && <b># {heading}</b>}<span _text>{text}</span></Link>
                  ))}
                </li>
              ))}
              {!pages.length && <li _empty>No results found</li>}
            </ul>
          )}
        </dialog>
      </>
    );
  }
}

style(Search, $ => ({
  _open: {
    bare: true,
    row: 4,
    boxSizing: "border-box",
    width: "100%",
    height: 36,
    padding: [6, 6, 6, 8],
    color: $.soft,
    background: $.fill,
    edge: true,
    borderRadius: 8,
    ":hover": { color: $.ink },
  },
  _span: { flex: 1, textAlign: "start", paddingInlineStart: 4 },
  _kbd: { font: "inherit", minWidth: 8, textAlign: "center", padding: [0, 6], background: $.paper, edge: true, borderRadius: 6 },
  _dialog: {
    width: "min(640px, 94vw)",
    margin: ["min(200px, 12vh)", "auto", "auto"],
    padding: 0,
    color: $.ink,
    background: $.paper,
    edge: true,
    borderRadius: $.radius,
    boxShadow: "0 20px 40px rgb(0 0 0 / 0.25)",
    "::backdrop": { background: "rgb(0 0 0 / 0.3)", backdropFilter: "blur(4px)" },
  },
  _label: { row: 8, padding: 12, color: $.soft },
  _input: { flex: 1, minWidth: 0, padding: 0, font: "inherit", fontSize: "1.125rem", color: $.ink, background: "none", border: 0, outline: "none", "::-webkit-search-cancel-button": { display: "none" } },
  _esc: { bare: true, padding: [5, 8], fontFamily: $.mono, fontSize: "0.7rem", edge: true, borderRadius: 6 },
  _ul: { listStyle: "none", margin: 0, padding: 6, maxHeight: "min(460px, 60vh)", overflowY: "auto", edge: "Top", fontSize: "0.875rem", lineHeight: "20px" },
  _strong: { display: "block", padding: [8, 10, 4], fontWeight: 500 },
  _b: { fontWeight: 500 },
  _result: { display: "grid", gap: 2, marginInlineStart: 12, padding: [7, 12], color: "inherit", textDecoration: "none", edge: "InlineStart", ":hover, :focus-visible": { background: $.here, outline: "none" } },
  _text: { padding: 0, color: $.soft },
  _empty: { padding: [36, 0], textAlign: "center", color: $.soft },
}));
