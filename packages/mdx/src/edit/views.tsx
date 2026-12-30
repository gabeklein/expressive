import { Editor } from './editor';
import { Bold, Code, Italic, Link, Pencil, Redo, Strike, Undo } from './icons';
import type { Tag } from './markdown';

export const isMac = navigator.platform.startsWith('Mac');

const keys = (key: string, shift?: boolean) =>
  isMac ? `${shift ? '⇧' : ''}⌘${key}` : `Ctrl+${shift ? 'Shift+' : ''}${key}`;

export const TOOLS: {
  tag: Tag;
  label: string;
  key: string;
  shift?: boolean;
  Icon: () => any;
}[] = [
  { tag: 'strong', label: 'Bold', key: 'B', Icon: Bold },
  { tag: 'em', label: 'Italic', key: 'I', Icon: Italic },
  { tag: 'del', label: 'Strikethrough', key: 'X', shift: true, Icon: Strike },
  { tag: 'code', label: 'Code', key: 'E', Icon: Code },
  { tag: 'a', label: 'Link', key: 'K', Icon: Link }
];

export function Popover() {
  const { isPicked, linking, pressing, is: editor } = Editor.get();

  return (
    <div
      data-popover
      data-open={isPicked && !pressing ? '' : undefined}
      role="toolbar"
      aria-label="Format text"
      ref={(el: HTMLElement | null) => {
        editor.popover = el ?? undefined;
      }}
      onMouseDown={(event: any) =>
        event.target.closest('input') || event.preventDefault()
      }>
      {linking ? <Address /> : <Formats />}
    </div>
  );
}

function Formats() {
  const { marks, is: editor } = Editor.get();

  return (
    <div data-tools>
      {TOOLS.map(({ tag, label, key, shift, Icon }) => (
        <button
          key={tag}
          type="button"
          title={`${label}  ${keys(key, shift)}`}
          aria-label={label}
          aria-pressed={marks.includes(tag)}
          onClick={() => editor.use(tag)}>
          <Icon />
        </button>
      ))}
    </div>
  );
}

function Address() {
  const { is: editor } = Editor.get();

  return (
    <form
      onSubmit={(event: any) => {
        event.preventDefault();
        editor.format('a', event.target.elements.href.value);
      }}>
      <input
        name="href"
        placeholder="Paste or type an address"
        autocomplete="off"
        spellcheck={false}
        ref={(el: HTMLElement | null) => {
          el?.focus({ preventScroll: true });
        }}
        onKeyDown={(event: any) => {
          if (event.key != 'Escape') return;
          event.stopPropagation();
          editor.unlink();
        }}
      />
      <button data-primary type="submit">
        Link
      </button>
    </form>
  );
}

export function Enter() {
  const { files, is: editor } = Editor.get();

  return (
    <button
      data-enter
      type="button"
      title={`Edit this page, or ${isMac ? '⌘' : 'Ctrl+'}click its text`}
      onClick={() => editor.enter()}>
      <Pencil />
      {files.some((x) => x.at != x.saved) ? 'Edit · unsaved' : 'Edit'}
    </button>
  );
}

export function Tools() {
  const current = Editor.get();
  const { files, is: editor } = current;
  const { at = 0, count = 1, conflict } = current.shownFile() ?? {};
  const unsaved = files.filter((x) => x.at != x.saved).length;

  return (
    <div data-tools>
      <span data-grip aria-hidden="true" />
      <button
        type="button"
        title={`Undo  ${keys('Z')}`}
        aria-label="Undo"
        disabled={!at}
        onClick={() => editor.undo(-1)}>
        <Undo />
      </button>
      <button
        type="button"
        title={`Redo  ${keys('Z', true)}`}
        aria-label="Redo"
        disabled={at == count - 1}
        onClick={() => editor.undo(1)}>
        <Redo />
      </button>
      <i />
      {conflict ? (
        <button
          type="button"
          title="Go back to what is on disk"
          onClick={() => editor.discard()}>
          Discard
        </button>
      ) : null}
      <button
        type="button"
        title="Stop editing  Esc"
        onClick={() => editor.leave()}>
        Done
      </button>
      <button
        data-primary
        type="button"
        title={`Save  ${keys('S')}`}
        disabled={!unsaved}
        onClick={() => editor.save()}>
        {unsaved > 1 ? `Save ${unsaved} files` : 'Save'}
      </button>
    </div>
  );
}
