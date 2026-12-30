import { Component, get } from '@expressive/mvc';

import { isProvided } from './components';
import { Editor } from './editor';
import * as icons from './icons';
import type { Kind } from './insert';

const BLOCKS: {
  kind: Kind;
  label: string;
  /** Other names to find it by. */
  words?: string;
  Icon: () => any;
  /** A component it is made with. */
  needs?: string;
}[] = [
  { kind: 'p', label: 'Text', words: 'paragraph', Icon: icons.Text },
  { kind: 'h2', label: 'Heading', words: 'h2 title', Icon: icons.Heading },
  { kind: 'h3', label: 'Subheading', words: 'h3', Icon: icons.Subheading },
  { kind: 'ul', label: 'Bulleted list', words: 'ul', Icon: icons.Bullets },
  { kind: 'ol', label: 'Numbered list', words: 'ol', Icon: icons.Numbers },
  { kind: 'code', label: 'Code', words: 'snippet', Icon: icons.Code },
  { kind: 'note', label: 'Note', words: 'callout alert tip', Icon: icons.Note },
  { kind: 'table', label: 'Table', Icon: icons.Table },
  { kind: 'steps', label: 'Steps', needs: 'Steps', Icon: icons.Steps },
  { kind: 'quote', label: 'Quote', words: 'blockquote', Icon: icons.Quote },
  { kind: 'hr', label: 'Divider', words: 'line rule hr', Icon: icons.Divider }
];

/** The blocks a page can have, by what is typed to find one. */
export const blocksFor = (query: string) =>
  BLOCKS.filter(
    ({ label, words = '', needs }) =>
      (!needs || isProvided(needs)) &&
      `${label} ${words}`.toLowerCase().includes(query.trim().toLowerCase())
  );

const focus = (el: HTMLElement | null) => el?.focus({ preventScroll: true });

/** Adds a block after the one it is beside. */
export function Plus() {
  const { adding, is: editor } = Editor.get();

  return (
    <button
      data-plus
      type="button"
      title="Add a block below"
      aria-label="Add a block below"
      aria-haspopup="listbox"
      aria-expanded={!!adding && adding.beside == editor.plus}
      ref={(el: HTMLElement | null) => {
        editor.plus = el ?? undefined;
        editor.point();
      }}
      onMouseDown={(event: any) => event.preventDefault()}
      onClick={() => editor.addNear()}>
      <icons.Plus />
    </button>
  );
}

/** The blocks there are to add, found by typing. */
export class Menu extends Component {
  editor = get(Editor);
  /** Of those found, the one that Enter adds. */
  at = 0;

  private press(event: KeyboardEvent) {
    const { at, editor } = this;
    const { query } = editor.adding!;
    const found = blocksFor(query);
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    const isSlash = event.key == '/' && !query;

    if (event.isComposing) return;
    if (step) this.at = (at + step + found.length) % (found.length || 1);
    else if (event.key == 'Enter') found[at] && editor.choose(found[at].kind);
    else if (event.key == 'Escape' || isSlash)
      editor.cancel(isSlash ? '/' : '');
    else return;

    event.preventDefault();
  }

  protected List() {
    const { at, editor, is: self } = this;
    const { query } = editor.adding!;
    const found = blocksFor(query);

    return (
      <>
        <input
          role="combobox"
          aria-label="Find a block"
          aria-expanded="true"
          aria-controls="mdx-blocks"
          aria-activedescendant={found[at] && `mdx-block-${found[at].kind}`}
          placeholder="Find a block"
          autocomplete="off"
          spellcheck={false}
          value={query}
          ref={focus}
          onInput={(event: any) => {
            editor.find(event.target.value);
            self.at = 0;
          }}
          onKeyDown={(event: any) => self.press(event)}
        />
        <div id="mdx-blocks" role="listbox" aria-label="Blocks">
          {found.map(({ kind, label, Icon }, i) => (
            <div
              key={kind}
              id={`mdx-block-${kind}`}
              role="option"
              aria-selected={i == at}
              ref={(el: HTMLElement | null) => {
                if (i == self.at) el?.scrollIntoView({ block: 'nearest' });
              }}
              onPointerMove={() => (self.at = i)}
              onClick={() => editor.choose(kind)}>
              <Icon />
              {label}
            </div>
          ))}
          {found.length ? null : <p>Nothing by that name</p>}
        </div>
      </>
    );
  }

  protected Snippet() {
    const { editor } = this;

    return (
      <form
        onSubmit={(event: any) => {
          const { lang, text } = event.target.elements;

          event.preventDefault();
          editor.insert({
            kind: 'code',
            lang: lang.value.trim(),
            text: text.value
          });
        }}
        onKeyDown={(event: any) => {
          const { ctrlKey, currentTarget, key, metaKey } = event;

          if (key == 'Escape') editor.cancel();
          else if (key == 'Enter' && (ctrlKey || metaKey))
            currentTarget.requestSubmit();
        }}>
        <textarea
          name="text"
          aria-label="Code"
          placeholder="Paste or type code"
          rows={8}
          spellcheck={false}
          ref={focus}
        />
        <div data-tools>
          <input
            name="lang"
            aria-label="Language"
            placeholder="Language, such as ts"
            autocomplete="off"
            spellcheck={false}
          />
          <button data-primary type="submit">
            Add
          </button>
        </div>
      </form>
    );
  }

  render() {
    const { editor, List, Snippet } = this;

    return (
      <div
        data-menu
        ref={(el: HTMLElement | null) => {
          editor.menu = el ?? undefined;
          editor.place();
        }}
        onMouseDown={(event: any) =>
          event.target.closest('input, textarea') || event.preventDefault()
        }>
        {editor.adding?.isCode ? <Snippet /> : <List />}
      </div>
    );
  }
}
