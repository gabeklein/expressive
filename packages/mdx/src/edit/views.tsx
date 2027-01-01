import { Editor, type End } from './editor';
import {
  Bold,
  Code,
  Diff,
  Italic,
  Link,
  Pencil,
  Plus,
  Redo,
  Strike,
  Undo
} from './icons';
import type { Tag } from './markdown';
import type { Stop } from './protocol';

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

const focus = (el: HTMLElement | null) => el?.focus({ preventScroll: true });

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
        ref={focus}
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

const isToday = (time: number) =>
  new Date(time).toDateString() == new Date().toDateString();

const timeOf = (time: number) =>
  new Date(time).toLocaleString(
    [],
    isToday(time)
      ? { hour: 'numeric', minute: '2-digit' }
      : { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }
  );

/** Undo and redo that can be dragged, and with a diff what to compare with. */
function Timeline() {
  const current = Editor.get();
  const { compared, scrubbing, is: editor } = current;
  const stops = current.stops();
  const saved = compared?.saved ?? `version ${current.shownFile()!.saved}`;
  const last = stops.length - 1;
  const to = current.indexOf('to');
  const from = compared ? current.indexOf('from') : 0;
  const left = (index: number) => (last ? (index / last) * 100 : 100);
  const ends: [End, number][] = compared
    ? [
        ['from', from],
        ['to', to]
      ]
    : [['to', to]];

  const step = (end: End) => (event: KeyboardEvent) => {
    const at = editor.indexOf(end);
    const next = {
      ArrowLeft: at - 1,
      ArrowDown: at - 1,
      ArrowRight: at + 1,
      ArrowUp: at + 1,
      Home: 0,
      End: last
    }[event.key];

    if (next == undefined) return;

    event.preventDefault();
    editor.slide(end, next);
  };
  const kindOf = ({ id, commit }: Stop, i: number) => {
    if (id == saved) return 'saved';
    if (commit) return 'commit';
    return i > to && !compared ? 'undone' : '';
  };

  return (
    <div
      data-track
      data-dense={last > 20 ? '' : undefined}
      onPointerDown={(event: any) => editor.scrub(event)}>
      <div data-line />
      <div
        data-span
        style={{
          left: `${last ? left(Math.min(from, to)) : 0}%`,
          right: `${100 - left(Math.max(from, to))}%`
        }}
      />
      {stops.map((stop, i) => (
        <span
          key={stop.id}
          data-stop={kindOf(stop, i)}
          style={{ left: `${left(i)}%` }}
        />
      ))}
      {ends.map(([end, at]) => {
        const { id, label, time } = stops[at]!;
        const when = id == saved ? 'Saved' : timeOf(time);

        return (
          <button
            key={end}
            type="button"
            role="slider"
            data-handle={end}
            data-held={scrubbing?.end == end ? '' : undefined}
            aria-label={end == 'to' ? 'Version' : 'Compare with'}
            aria-valuemin={0}
            aria-valuemax={last}
            aria-valuenow={at}
            aria-valuetext={`${label}, ${when}`}
            style={{ left: `${left(at)}%` }}
            onKeyDown={step(end)}>
            <span data-tip>
              {label}
              <small>{when}</small>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Caption({ stop, isSaved }: { stop: Stop; isSaved: boolean }) {
  const { label, commit, time } = stop;

  return (
    <div data-caption title={label}>
      <b>{label}</b>
      <small>
        {[isSaved ? 'Last save' : commit, timeOf(time)]
          .filter(Boolean)
          .join(' · ')}
      </small>
    </div>
  );
}

/** What is compared, and how much differs. */
export function Changes() {
  const current = Editor.get();
  const { compared, is: editor } = current;
  const { count, same, error, saved } = compared!;
  const stops = current.stops();
  const from = stops[current.indexOf('from')]!;
  const to = stops[current.indexOf('to')]!;
  const file = current.shownFile()!;

  return (
    <div data-changes>
      <Caption stop={from} isSaved={from.id == saved} />
      <output>
        {error ??
          (count
            ? `${count} ${count == 1 ? 'change' : 'changes'}`
            : same
              ? 'No changes'
              : 'No visible changes')}
      </output>
      <Caption stop={to} isSaved={to.id == saved} />
      <button
        type="button"
        title="Go back to what is on disk"
        disabled={file.at == file.saved}
        onClick={() => editor.discard()}>
        Discard
      </button>
    </div>
  );
}

export function Tools() {
  const current = Editor.get();
  const { adding, files, compared, is: editor } = current;
  const file = current.shownFile();
  const { at = 0, versions = [], conflict } = file ?? {};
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
        disabled={!versions[at + 1]}
        onClick={() => editor.undo(1)}>
        <Redo />
      </button>
      {file ? <Timeline /> : null}
      <button
        type="button"
        title="Show what changed since the last save"
        aria-label="Diff"
        aria-pressed={!!compared}
        disabled={!file}
        onClick={() => editor.diff()}>
        <Diff />
      </button>
      <button
        type="button"
        title="Add a block"
        aria-label="Add a block"
        aria-haspopup="listbox"
        aria-expanded={!!adding && adding.beside != editor.plus}
        disabled={!file || !!compared}
        onClick={(event: any) => editor.add(event.currentTarget)}>
        <Plus />
      </button>
      <i />
      {conflict && !compared ? (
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
