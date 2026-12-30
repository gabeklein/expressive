// @vitest-environment happy-dom

import * as runtime from '@expressive/dom/jsx-runtime';
import { render } from '@expressive/dom';
import { evaluate } from '@mdx-js/mdx';
import remarkGfm from 'remark-gfm';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import mdx from '../vite';
import { BLANK } from './blank';
import type { Hot } from './connection';
import type { Editor } from './editor';
import edit from './plugin';
import { rehypeRanges } from './ranges';

const LOCAL = { origin: 'http://localhost:5173', host: 'localhost:5173' };
const FORMATS = ['Bold', 'Italic', 'Strikethrough', 'Code', 'Link'];

vi.setConfig({ testTimeout: 30_000 });

let root: string;
let main: HTMLElement;
let cleanup: (() => void)[] = [];
/** Where a click lands, as a browser would find it. */
let caret: Range | null;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'editor-'));
  main = document.body.appendChild(document.createElement('main'));
  caret = null;
  document.caretRangeFromPoint = () => caret;
  Object.assign(document, { fonts: { ready: Promise.resolve() } });
  Selection.prototype.modify = function (_, direction, unit) {
    const { anchorNode, anchorOffset, focusNode, focusOffset } = this;
    const { length } = focusNode!.textContent!;
    const step = direction == 'forward' ? 1 : -1;
    const to = unit == 'character' ? focusOffset + step : step > 0 ? length : 0;

    this.setBaseAndExtent(anchorNode!, anchorOffset, focusNode!, to);
  };
  HTMLElement.prototype.setPointerCapture = () => {};
});

afterEach(() => {
  for (const clean of cleanup.splice(0).reverse()) clean();
  getSelection()!.removeAllRanges();
  document.body.replaceChildren();
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  rmSync(root, { recursive: true });
});

const wait = (ms = 0) => new Promise((done) => setTimeout(done, ms));
const body = () =>
  main.innerHTML
    .replace(/<!--.*?-->|<\/?mdx-text[^>]*>/g, '')
    .replace(/ (contenteditable|tabindex)="[^"]*"/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/\n/g, '');
const runs = () => [...main.querySelectorAll<HTMLElement>('mdx-text')];
const run = (text: string) =>
  runs().find((x) => x.textContent!.includes(text))!;
const button = (label: string) =>
  [
    ...document.querySelectorAll<HTMLButtonElement>('[data-mdx-editor] button')
  ].find(
    (x) => x.getAttribute('aria-label') == label || x.textContent == label
  )!;
const message = () => document.querySelector('[data-bar] p')?.textContent ?? '';
const popover = () =>
  document.querySelector('[data-popover]')!.hasAttribute('data-open');

/** A dev server and its files, and a page showing the first of them as it changes. */
async function app(files: Record<string, string>) {
  const place = main;
  const plugin = edit() as any;
  const pages = mdx({ highlight: false }) as any;
  const httpServer = new EventEmitter();
  const events = new EventEmitter();
  const page = new EventEmitter();
  const _socket = { remoteAddress: '127.0.0.1' };
  const context = { environment: { config: { consumer: 'client' } } };
  const shown = Object.keys(files);
  const client = {
    socket: { _socket },
    send: (event: string, data: any) =>
      void setTimeout(() => page.emit(event, data))
  };
  /** What asks are answered with, in place of being done. */
  const refuse: Record<string, (string | Error)[]> = {};
  let rendered = '';

  const source = (name = shown[0]!) =>
    plugin.load.call(context, join(root, name)) as string;

  async function show() {
    const sources = shown.map((x) => source(x));
    const contents = await Promise.all(
      sources.map((value, i) =>
        evaluate({ value, path: shown[i]! }, {
          ...runtime,
          baseUrl: import.meta.url,
          remarkPlugins: [remarkGfm],
          rehypePlugins: [
            [rehypeRanges, { nameOf: (x: string) => x, mark: true }]
          ]
        } as any)
      )
    );
    const next = document.createElement('div');

    await wait(2);

    render(
      <>
        {contents.map(({ default: Content }: any) => (
          <Content
            components={{
              Note: (props: any) => <aside>{props.children}</aside>
            }}
          />
        ))}
      </>,
      next
    );
    place.replaceChildren(...next.childNodes);
    rendered = sources.join();
    await wait();
  }

  const config = { root, command: 'serve', plugins: [plugin, pages] };

  pages.configResolved(config);
  plugin.configResolved(config);
  plugin.configureServer({
    httpServer,
    ws: { clients: [client], on: events.on.bind(events) },
    environments: {
      client: {
        moduleGraph: { getModulesByFile: () => [{}] },
        reloadModule: async () => {
          await show();
        }
      }
    }
  });
  httpServer.emit('upgrade', { headers: LOCAL, socket: _socket });

  for (const [name, source] of Object.entries(files)) {
    writeFileSync(join(root, name), source);
    await plugin.transform.handler.call(context, source, join(root, name));
  }

  await show();

  const hot: Hot = {
    on: page.on.bind(page),
    off: page.off.bind(page),
    send(event, data: any) {
      const error = refuse[data.do]?.shift();

      if (error instanceof Error) throw error;

      setTimeout(() =>
        error
          ? page.emit('expressive-edit:reply', { rid: data.rid, error })
          : events.emit(event, data, client)
      );
    }
  };

  return {
    hot,
    page,
    refuse,
    /** Says a page's text went elsewhere. */
    move: (blocks: [number, number][] = []) =>
      page.emit('expressive-edit:moved', {
        from: runs()[0]!.dataset.edit!.split(':')[0],
        to: 'next',
        runs: [],
        blocks,
        lost: []
      }),
    source,
    show: (...names: string[]) => {
      shown.splice(0, 9, ...names);
      return show();
    },
    disk: (name = shown[0]!) => readFileSync(join(root, name), 'utf8'),
    /** Whether the page has rendered what the server has. */
    isShown: () => rendered == shown.map((x) => source(x)).join(),
    async write(source: string, name = shown[0]!) {
      const file = join(root, name);

      writeFileSync(file, source);
      await plugin.hotUpdate.handler.call(context, {
        file,
        modules: [],
        read: () => source
      });
      await show();
    }
  };
}

async function open(source: string, { mac = false, others = {} } = {}) {
  vi.resetModules();
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue(
    mac ? 'MacIntel' : 'Linux'
  );

  const { Editor: Type } = await import('./editor');
  const web = await import('@expressive/dom');
  const server = await app({ 'page.mdx': source, ...others });
  let editor!: Editor;

  class Spy extends Type {
    protected new() {
      editor = this;
      return super.new();
    }
  }

  const mount = () => {
    const at = document.body.appendChild(document.createElement('div'));
    const unmount = web.render(<Spy hot={server.hot} />, at);
    const close = () => {
      unmount();
      at.remove();
    };

    cleanup.push(close);

    return close;
  };
  const close = mount();

  await vi.waitFor(() => expect(editor.files).not.toEqual([]));

  return {
    ...server,
    get editor() {
      return editor;
    },
    close,
    mount,
    async is(wanted: string, name?: string) {
      await vi.waitFor(() => {
        expect(server.source(name)).toBe(wanted);
        expect(server.isShown()).toBe(true);
        expect((editor as any).busy).toBe(0);
      }, 2000);
      await wait(5);
    }
  };
}

const fire = (
  target: EventTarget,
  type: string,
  init: object = {},
  Type: any = Event
) => {
  const event = new Type(type, { bubbles: true, cancelable: true, ...init });

  for (const [name, value] of Object.entries(init))
    if (event[name] !== value) Object.defineProperty(event, name, { value });

  target.dispatchEvent(event);

  return event;
};
const host = () =>
  document.querySelector<HTMLElement>('[contenteditable=plaintext-only]');

function click(target: Element, init: object = {}) {
  fire(target, 'pointerdown');
  fire(target, 'pointerup');

  return fire(target, 'click', init, MouseEvent);
}

/** Clicks text just before `to`, or at its end. */
function clickAt(text: string, to = '', init?: object) {
  const el = run(text);
  const node = el.lastChild!;
  const at = to ? node.textContent!.indexOf(to) : node.textContent!.length;

  caret = document.createRange();
  caret.setStart(node, at);
  getSelection()!.collapse(node, at);

  return click(el, init);
}

const key = (
  key: string,
  init: object = {},
  target: EventTarget = host() ?? document.body
) => fire(target, 'keydown', { key, ...init }, KeyboardEvent);
const command = (letter: string, init: object = {}) =>
  key(letter, { ctrlKey: true, ...init });
const input = (inputType: string, init: object = {}) =>
  fire(host()!, 'beforeinput', { inputType, ...init });
const type = (text: string) => {
  for (const data of text) input('insertText', { data });
};

/** Selects from the start of one text to the end of another. */
function select(from: string, to = from) {
  const [a, b] = [run(from), run(to)];

  getSelection()!.setBaseAndExtent(
    a.lastChild!,
    a.textContent!.indexOf(from),
    b.lastChild!,
    b.textContent!.indexOf(to) + to.length
  );
}

const TABLE =
  '| Name | Description |\n| --- | --- |\n| First | What it is |\n| Second | What it is |';
const menu = () => document.querySelector<HTMLElement>('[data-menu]');
const plus = () => button('Add a block below');
const field = (name = 'input') => menu()!.querySelector<any>(name)!;
const options = () =>
  [...menu()!.querySelectorAll('[role=option]')].map((x) => x.textContent);
const find = (value: string) => fire(field(), 'input', { target: { value } });
/** Presses a key in the menu. */
const choose = (name: string, init?: object) => key(name, init, field());

const both = async (source: string, options?: Parameters<typeof open>[1]) => {
  const app = await open(source, options);

  app.editor.enter();
  await wait();

  return app;
};

it('will edit nothing until asked to', async () => {
  const { is } = await open('One.\n');

  expect(click(run('One')).defaultPrevented).toBe(false);
  expect(host()).toBe(null);
  expect(button('Edit')).toBeTruthy();

  clickAt('One', '', { ctrlKey: true });
  type(' two');
  expect(body()).toBe('<p>One. two</p>');
  await is('One. two\n');
});

it('will edit any text at a click once in edit mode', async () => {
  const app = await both(
    'One.\n\n- Two\n- Three <Note>x</Note>\n\n[Four](/four)\n\n---\n'
  );

  clickAt('One', 'e');
  type('X');
  expect(host()!.textContent).toBe('OnXe.');
  clickAt('Four');
  type('5');
  await app.is(
    'OnXe.\n\n- Two\n- Three <Note>x</Note>\n\n[Four5](/four)\n\n---\n'
  );

  const [, item] = main.querySelectorAll('li');

  click(item!);
  expect(host()).toBe(item);
  expect(main.querySelector('aside')!.getAttribute('contenteditable')).toBe(
    'false'
  );
  expect(click(item!).defaultPrevented).toBe(true);

  click(main.querySelector('hr')!);
  expect(host()).toBe(null);
  expect(main.querySelector('[contenteditable]')).toBe(null);
  expect(app.editor.active).toBe(true);
});

it('will leave links and controls to the page', async () => {
  const app = await both(
    '[One](/one) <button>Two</button>\n\n[Three](#three)\n'
  );

  expect(click(run('One'), { ctrlKey: true }).defaultPrevented).toBe(false);
  expect(click(main.querySelector('button')!).defaultPrevented).toBe(false);
  expect(host()).toBe(null);
  click(run('Three'), { ctrlKey: true });
  expect(host()).toBeTruthy();
  click(button('Bold'));
  expect(app.editor.editing).toBe(true);
});

it('will leave the text at escape, then the mode', async () => {
  const { editor } = await both('One.\n');

  clickAt('One');
  key('Escape');
  expect(host()).toBe(null);
  expect(editor.active).toBe(true);

  const dialog = document.body.appendChild(document.createElement('dialog'));

  dialog.setAttribute('open', '');
  key('Escape');
  expect(editor.active).toBe(true);
  dialog.remove();
  key('Escape', {}, document.body.appendChild(document.createElement('input')));
  expect(editor.active).toBe(true);
  key('Escape', { isComposing: true });
  expect(editor.active).toBe(true);
  key('a');
  key('Escape', {}, document);
  expect(editor.active).toBe(false);
  await vi.waitFor(() => expect(button('Edit')).toBeTruthy());
  click(button('Edit'));
  clickAt('One');
  editor.leave();
  expect(host()).toBe(null);
});

it('will stay in the mode when the page loads again', async () => {
  const app = await both('One.\n');

  clickAt('One');
  type(' Two');
  key('Escape');
  await app.is('One. Two\n');
  app.close();
  app.mount();
  clickAt('One');
  expect(host()).toBeTruthy();
});

it('will save, undo and redo from the keyboard', async () => {
  const app = await both('One.\n');

  expect(command('z').defaultPrevented).toBe(false);
  clickAt('One');
  type(' Two');
  expect(command('s').defaultPrevented).toBe(true);
  await vi.waitFor(() => expect(app.disk()).toBe('One. Two\n'));
  command('z');
  await app.is('One.\n');
  command('z');
  command('Z', { shiftKey: true });
  await app.is('One. Two\n');
  command('z', { shiftKey: true });
  key('Enter', { ctrlKey: true });
  await vi.waitFor(() => expect(host()).toBe(null));
  expect(command('q').defaultPrevented).toBe(false);
  command('z');
  await app.is('One.\n');
  await vi.waitFor(() => expect(button('Undo').disabled).toBe(true));
  click(button('Redo'));
  await app.is('One. Two\n');
  await vi.waitFor(() => expect(button('Undo').disabled).toBe(false));
  click(button('Undo'));
  await app.is('One.\n');
  await vi.waitFor(() => expect(button('Save').disabled).toBe(false));
  click(button('Save'));
  await vi.waitFor(() => expect(app.disk()).toBe('One.\n'));
  click(button('Done'));
  expect(app.editor.active).toBe(false);
});

it('will use the command key on a Mac', async () => {
  const app = await open('One [two](/two).\n', { mac: true });

  click(run('One'), { ctrlKey: true });
  expect(host()).toBe(null);
  clickAt('One', '', { metaKey: true });
  type('x');
  key('s', { metaKey: true });
  await vi.waitFor(() => expect(app.disk()).toBe('One x[two](/two).\n'));
  await vi.waitFor(() => expect(button('Bold').title).toBe('Bold  ⌘B'));
  expect(button('Strikethrough').title).toBe('Strikethrough  ⇧⌘X');
  key('Escape');
  app.editor.leave();
  await vi.waitFor(() => expect(button('Edit').title).toContain('⌘click'));
});

it('will delete, by character, word and line', async () => {
  const app = await both('One two three\n');

  clickAt('One', 'two');
  input('deleteContentBackward');
  expect(body()).toBe('<p>Onetwo three</p>');
  input('deleteContentForward');
  expect(body()).toBe('<p>Onewo three</p>');
  input('deleteWordForward');
  expect(body()).toBe('<p>One</p>');
  type('!!');
  input('deleteSoftLineBackward');
  await app.is('\u200b\u2060\n');
  input('formatIndent');
  type(' A');
  await app.is('A\n');
});

it('will format what is selected, and undo it', async () => {
  const app = await both('One two three\n\nFour\n');

  clickAt('One');
  select('two');
  await vi.waitFor(() => expect(popover()).toBe(true));
  click(button('Bold'));
  await app.is('One **two** three\n\nFour\n');
  await vi.waitFor(() =>
    expect(button('Bold').getAttribute('aria-pressed')).toBe('true')
  );
  expect(String(getSelection())).toBe('two');
  command('b');
  await app.is('One two three\n\nFour\n');
  command('i');
  await app.is('One *two* three\n\nFour\n');
  command('X', { shiftKey: true });
  await app.is('One *~~two~~* three\n\nFour\n');

  key('Escape');
  for (const x of FORMATS) button(x) && app.editor.use('strong');
  clickAt('Four', 'u');
  command('e');
  await app.is('One *~~two~~* three\n\n`Four`\n');
});

it('will link text by an address typed in the popover', async () => {
  const app = await both('One two\n');
  const field = () =>
    vi.waitFor(() => {
      const el = document.querySelector<HTMLInputElement>('[name=href]');
      expect(el).toBeTruthy();
      return el!;
    });

  clickAt('One', 'wo');
  command('k');

  const input = await field();

  expect(fire(input, 'mousedown').defaultPrevented).toBe(false);
  key('a', {}, input);
  expect(app.editor.linking).toBe(true);
  key('Escape', {}, input);
  expect(app.editor.linking).toBe(false);
  await vi.waitFor(() => expect(button('Link').type).toBe('button'));
  expect(fire(button('Link'), 'mousedown').defaultPrevented).toBe(true);
  click(button('Link'));

  const next = await field();

  await app.show('page.mdx');
  next.value = 'https://a.dev';
  fire(next.form!, 'submit');
  await app.is('One [two](https://a.dev)\n');

  await vi.waitFor(() => expect(app.editor.marks).toEqual(['a']));
  command('k');
  await app.is('One two\n');
});

it('will start and join paragraphs, typing on without a pause', async () => {
  const app = await both('One two.\n');

  clickAt('One', ' two');
  key('Enter');
  type('Now');
  key('Enter');
  type('x');
  input('deleteContentBackward');
  key('Enter');
  key('ArrowLeft');
  key('ArrowRight');
  type('Last');
  await app.is('One\n\nNow\n\n\u200b\u2060\n\nLasttwo.\n');
  key('Enter', { shiftKey: true });
  key('Escape');
  await app.is('One\n\nNow\n\nLasttwo.\n');

  clickAt('Now', 'Now');
  input('deleteContentBackward');
  type('+');
  await app.is('One+Now\n\nLasttwo.\n');
  clickAt('One+Now');
  input('deleteContentForward');
  await app.is('One+NowLasttwo.\n');
  clickAt('One', 'One');
  input('deleteContentBackward');
  clickAt('One');
  input('deleteContentForward');
  input('insertParagraph');
  type('End');
  await app.is('One+NowLasttwo.\n\nEnd\n');
});

it('will replace across formatting, and paste paragraphs', async () => {
  const app = await both('One **two** three\n\nFour\n');

  clickAt('One');
  select('ne', 'tw');
  type('x');
  type('y');
  await app.is('Oxy**o** three\n\nFour\n');

  const paste = (text: string, target: Element = host()!) =>
    fire(target, 'paste', { clipboardData: { getData: () => text } });

  expect(paste('no', run('Four')).defaultPrevented).toBe(false);
  clickAt('Four');
  expect(paste('\r\n5\n6\n\nSeven').defaultPrevented).toBe(true);
  await app.is('Oxy**o** three\n\nFour 5 6\n\nSeven\n');
  expect(fire(host()!, 'dragstart').defaultPrevented).toBe(true);
  expect(fire(run('Oxy'), 'dragstart').defaultPrevented).toBe(false);
});

it('will take a correction, and what an input method writes', async () => {
  const app = await both('One two\n');
  const el = run('One');
  const range = (from: number, to: number) => ({
    startContainer: el.lastChild,
    startOffset: from,
    endContainer: el.lastChild,
    endOffset: to
  });

  clickAt('One');
  input('insertReplacementText', {
    data: 'Two',
    getTargetRanges: () => [range(0, 3)]
  });
  input('insertReplacementText', {
    data: null,
    dataTransfer: { getData: () => 'one' },
    getTargetRanges: () => [range(4, 7)]
  });
  expect(body()).toBe('<p>Two one</p>');

  const compose = (event: string, target: EventTarget = host()!) =>
    fire(target, event);

  compose('compositionstart');
  expect(input('insertCompositionText').defaultPrevented).toBe(false);
  expect(input('insertText', { isComposing: true }).defaultPrevented).toBe(
    false
  );
  (el.lastChild as Text).data = 'Two one\u00a0に';
  getSelection()!.collapse(el.lastChild!, 9);
  compose('input');
  app.editor.flush();
  main.append(document.createElement('i'));
  await wait();
  expect(app.source()).toBe('One two\n');
  fire(host()!, 'compositionend', { data: ' に' });
  await app.is('Two one に\n');
  compose('input', document.body);
});

it('will keep typing that comes while a change is sent', async () => {
  const app = await both('One\n\nTwo\n');

  clickAt('One');
  type('a ');
  app.editor.flush();
  await wait();
  type('b');
  await app.is('Onea b\n\nTwo\n');
  type(' ');
  await app.editor.flush();
  await app.editor.flush();
  expect(run('One').textContent).toBe('Onea b\u00a0');
  key('Escape');
  await vi.waitFor(() => expect(run('One').textContent).toBe('Onea b'));
});

it('will go on typing in and after an address as it becomes a link', async () => {
  const app = await both('One\n\nTwo\n');

  clickAt('One');
  type(' https://a.dev');
  app.editor.flush();
  await wait();
  type('/x y');
  await app.is('One https://a.dev/x y\n\nTwo\n');
  await vi.waitFor(() => expect(body()).toContain('>https://a.dev/x</a> y'));

  clickAt('Two');
  type(' https://b.dev');
  app.editor.flush();
  await wait();
  type('?');
  clickAt('One');
  await app.is('One https://a.dev/x y\n\nTwo https://b.dev?\n');
  expect(message()).toBe('');
});

it('will say why a change was refused, and take it back on leaving', async () => {
  const app = await both('`a`\n\nTwo\n');

  clickAt('a');
  type('`');
  await vi.waitFor(() => expect(message()).toContain("can't hold this"));
  key('Enter');
  await wait(60);
  expect(message()).toContain("can't hold this");
  expect(app.source()).toBe('`a`\n\nTwo\n');
  clickAt('Two');
  type('!');
  await app.is('`a`\n\nTwo!\n');
  await vi.waitFor(() => expect(body()).toContain('<code>a`</code>'));
  key('Escape');
  await vi.waitFor(() => expect(body()).toContain('<code>a</code>'));

  clickAt('Two');
  select('Two');
  app.editor.format('a', 'javascript:x');
  await vi.waitFor(() => expect(message()).toContain("can't be linked"));
});

it('will keep up with changes made elsewhere, and discard to them', async () => {
  const app = await both('One\n\nTwo\n');

  clickAt('One');
  type('!');
  await app.write('Zero\n\nOne\n\nTwo\n');
  await app.is('Zero\n\nOne!\n\nTwo\n');
  expect(host()!.textContent).toBe('One!');
  type('?');
  await app.is('Zero\n\nOne!?\n\nTwo\n');
  await app.write('Zero\n\nUno\n\nTwo\n');
  await vi.waitFor(() => expect(button('Discard')).toBeTruthy());
  click(button('Discard'));
  await app.is('Zero\n\nUno\n\nTwo\n');

  await vi.waitFor(() => expect(host()!.textContent).toBe('Uno'));
  await app.write('Two\n');
  await vi.waitFor(() => expect(host()).toBe(null));
});

it('will edit several files, and say how many are unsaved', async () => {
  const app = await both('One\n', { others: { 'b.mdx': 'Two\n' } });

  clickAt('One');
  type('!');
  clickAt('Two');
  type('!');
  await app.is('Two!\n', 'b.mdx');
  await vi.waitFor(() => expect(button('Save 2 files')).toBeTruthy());
  click(button('Save 2 files'));
  await vi.waitFor(() => expect(app.disk('b.mdx')).toBe('Two!\n'));
  expect(app.disk()).toBe('One!\n');
});

it('will show nothing on a page without prose', async () => {
  const app = await open('One\n');

  app.editor.undo(-1);
  main.replaceChildren();
  await vi.waitFor(() =>
    expect(document.querySelector('[data-bar]')).toBe(null)
  );
  app.editor.undo(-1);
  app.editor.discard();
  await wait(20);
  expect(message()).toBe('');
});

it('will put the popover where there is room', async () => {
  const app = await both('One\n');
  const rect = vi.spyOn(Range.prototype, 'getBoundingClientRect');
  const at = (top: number) =>
    ({ left: 500, width: 20, top, bottom: top + 20 }) as DOMRect;
  const el = document.querySelector<HTMLElement>('[data-popover]')!;

  clickAt('One');
  rect.mockReturnValue(at(300));
  select('One');
  await vi.waitFor(() => expect(el.style.top).toBe('290px'));
  expect(el.style.left).toBe('510px');
  rect.mockReturnValue(at(4));
  fire(document, 'scroll');
  expect(el.style.top).toBe('34px');
  expect(el.hasAttribute('data-below')).toBe(true);
  dispatchEvent(new Event('resize'));
  expect(app.editor.isPicked).toBe(true);
});

it('will drag the bar, keeping it on screen and in its place', async () => {
  const app = await both('One\n');
  const bar = () => document.querySelector<HTMLElement>('[data-bar]')!;
  const drag = (x: number, y: number) => {
    fire(bar(), 'pointermove', { clientX: x, clientY: y });
    fire(bar(), 'lostpointercapture');
  };

  await vi.waitFor(() => expect(button('Undo')).toBeTruthy());
  fire(button('Undo'), 'pointerdown');
  drag(50, 60);
  expect(app.editor.at).toBe(undefined);
  expect(fire(bar(), 'mousedown').defaultPrevented).toBe(true);
  fire(bar(), 'pointerdown', { clientX: 0, clientY: 0, pointerId: 1 });
  fire(bar(), 'lostpointercapture');
  fire(bar(), 'pointerdown', { clientX: 0, clientY: 0, pointerId: 1 });
  drag(50, 5000);
  await vi.waitFor(() => expect(bar().style.left).toBe('50px'));
  expect(bar().style.top).toBe(`${innerHeight - 8}px`);
  fire(bar(), 'pointerdown', {
    clientX: 0,
    clientY: 0,
    pointerId: 1
  });
  drag(50, 60);
  app.close();
  app.mount();
  expect(app.editor.at).toEqual({ x: 50, y: 60 });
  dispatchEvent(new Event('resize'));
  app.close();
  localStorage.setItem('expressive-edit:bar', '{"x":9000,"y":0}');
  app.mount();
});

it('will edit what was dragged over, and format nothing at a space', async () => {
  const app = await both('One  -  two **three** **four**\n');

  select('two');
  click(run('One'));
  expect(String(getSelection())).toBe('two');
  input('deleteContentBackward');
  await app.is('One  -   **three** **four**\n');

  const [, , gap] = runs();

  getSelection()!.setBaseAndExtent(gap!.lastChild!, 0, gap!.lastChild!, 1);
  command('b');
  await app.is('One  -   **three** **four**\n');
  clickAt('One', ' -');
  getSelection()!.collapse(run('One').lastChild!, 4);
  command('b');
  key('a');
  await app.is('One  -   **three** **four**\n');
});

it('will finish what was typed before the text is left', async () => {
  const app = await both('One\n\nTwo\n');

  clickAt('One');
  key('Enter');
  type('x');
  key('ArrowLeft');
  key('Escape');
  await app.is('One\n\nx\n\nTwo\n');
  await vi.waitFor(() => expect(host()).toBe(null));

  clickAt('Two');
  key('Enter');
  await app.is('One\n\nx\n\nTwo\n\n\u200b\u2060\n');
  fire(host()!, 'paste', { clipboardData: { getData: () => '' } });
  fire(host()!, 'input');
  expect(app.source()).toContain('\u200b');
  (host()!.firstChild!.lastChild as Text).data = 'Three';
  getSelection()!.collapse(host()!.firstChild!.lastChild!, 5);
  fire(host()!, 'input');
  await app.is('One\n\nx\n\nTwo\n\nThree\n');
});

it('will send what was typed on a page since left', async () => {
  const app = await both('One\n', { others: { 'b.mdx': 'Two\n' } });

  await app.show('page.mdx');
  clickAt('One');
  type('!');
  await app.show('b.mdx');
  await app.is('One!\n', 'page.mdx');
  app.editor.leave();
  await vi.waitFor(() => expect(button('Edit · unsaved')).toBeTruthy());
});

it('will try again when the page changed first, and say if it cannot', async () => {
  const app = await both('One\n\nTwo\n');

  clickAt('One');
  app.refuse.apply = ['stale'];
  type('!');
  await app.is('One!\n\nTwo\n');

  app.refuse.apply = Array(10).fill('stale');
  type('?');
  await app.editor.flush();
  key('Escape');
  await app.editor.flush();
  await app.is('One!?\n\nTwo\n');

  app.refuse.travel = ['stale'];
  app.editor.undo(-1);
  await vi.waitFor(() => expect(message()).toContain('try again'));
  app.refuse.discard = ['No.'];
  app.editor.discard();
  await vi.waitFor(() => expect(message()).toBe('No.'));
  app.refuse.save = [new Error('Gone')];
  app.editor.save();
  await vi.waitFor(() => expect(message()).toBe('Error: Gone'));
});

it('will say what was left out when its text is gone', async () => {
  const app = await both('One\n\nTwo\n');

  clickAt('One');
  type('!');
  app.refuse.apply = ['stale'];
  void app.editor.flush();
  await Promise.resolve();
  app.move();
  await vi.waitFor(() => expect(message()).toContain('“One!” was left out'));
  main.append('');
  await wait(5);
  expect(host()).toBe(null);
  click(run('Two'));
  expect(host()).toBe(null);
});

it('will say what was left out before it was sent', async () => {
  const app = await both('One\n\nTwo\n');

  clickAt('One');
  type('!');
  void app.editor.flush();
  for (let i = 0; i < 20; i++) await Promise.resolve();
  type('?');
  clickAt('Two');
  type('!');
  app.move();
  await vi.waitFor(() => expect(message()).toContain('was left out'));
  await app.editor.flush();
});

it('will change nothing once its paragraph is gone', async () => {
  const app = await both('One\n');

  clickAt('One');
  app.move([[0, 9]]);
  key('Enter');
  run('One').dataset.edit = 'next:0:0';
  await wait(20);
  expect(app.source()).toBe('One\n');
});

it('will go on typing before an address as it becomes a link', async () => {
  const app = await both('One\n\nTwo\n');

  clickAt('One');
  type(' https://a.dev');
  void app.editor.flush();
  await Promise.resolve();
  getSelection()!.collapse(run('One').lastChild!, 0);
  type('x');
  await app.is('xOne https://a.dev\n\nTwo\n');

  clickAt('Two');
  type(' https://b.dev');
  void app.editor.flush();
  await Promise.resolve();
  clickAt('One');
  await app.is('xOne https://a.dev\n\nTwo https://b.dev\n');
  expect(message()).toBe('');
});

it('will let go of the text when something else takes the focus', async () => {
  const app = await both('One\n\nTwo\n');
  const field = document.body.appendChild(document.createElement('input'));

  clickAt('One');
  field.focus();
  await vi.waitFor(() => expect(host()).toBe(null));

  clickAt('One');
  key('Enter');
  type('x');
  input('deleteContentBackward');
  field.focus();
  await app.is('One\n\nx\n\nTwo\n');
  expect(document.activeElement).toBe(field);
  await vi.waitFor(() => expect(host()).toBe(null));
  expect(app.editor.active).toBe(true);
});

it('will keep what is done quickly in order, and in its place', async () => {
  const app = await both('One\n\nTwo\n');

  clickAt('One');
  select('One');
  command('b');
  key('ArrowRight');
  type('Z');
  clickAt('Two');
  type('Y');
  command('z');
  type('X');
  await app.is('**OneZ**\n\nTwoX\n');
  key('Enter');
  input('deleteContentBackward');
  type('Q');
  key('Escape');
  input('deleteContentBackward');
  await app.is('**OneZ**\n\nTwoXQ\n');
  expect(message()).toBe('');
});

it('will go on after something queued fails', async () => {
  const app = await both('One\n');

  clickAt('One');
  key('Enter');
  vi.spyOn(Selection.prototype, 'modify').mockImplementationOnce(() => {
    throw new Error('Not here');
  });
  type('ab');
  input('deleteContentBackward');
  type('c');
  await app.is('One\n\nabc\n');
});

it('will tell spaces it shows from those in the file', async () => {
  const app = await both('One\u00a0two\n');

  clickAt('One');
  type('  x ');
  expect(run('One').textContent).toBe('One\u00a0two \u00a0x\u00a0');
  type('!');
  await app.is('One\u00a0two  x !\n');
});

it('will start a paragraph though the file changed first', async () => {
  const app = await both('One\n\nTwo\n');

  clickAt('One');
  app.refuse.apply = ['stale', 'stale'];
  key('Enter');
  type('x');
  await app.is('One\n\nx\n\nTwo\n');
});

it('will delete across what is becoming a link', async () => {
  const app = await both('One **two** three\n');

  clickAt('One');
  type('https://a.dev x');
  select('x', 'tw');
  input('deleteContentBackward');
  await app.is('One https://a.dev **o** three\n');
});

it('will place what an input method wrote though the page was redrawn', async () => {
  const app = await both('One\n\nTwo\n');

  clickAt('One');
  type('ab');
  void app.editor.flush();
  fire(host()!, 'compositionstart');
  await app.is('Oneab\n\nTwo\n');
  fire(host() ?? document, 'compositionend', { data: '日本' });
  type('c');
  await app.is('Oneab日本c\n\nTwo\n');

  fire(document, 'compositionstart');
  fire(document, 'compositionend', { data: 'x' });
  key('Enter');
  fire(host()!, 'compositionstart');
  fire(host()!, 'compositionend', { data: '語' });
  await app.is('Oneab日本c\n\n語\n\nTwo\n');
  fire(host()!, 'compositionstart');
  fire(host()!, 'compositionend', { data: '' });
  await app.is('Oneab日本c\n\n語\n\nTwo\n');
});

it('will take an accent put in by the browser', async () => {
  const app = await both('One  cafe\u00a0x\n');

  clickAt('One');
  const node = run('One').lastChild as Text;

  type(' y');
  node.data = node.data.replace('fe', 'fé');
  getSelection()!.collapse(node, 9);
  fire(host()!, 'input');
  type('!');
  fire(host()!, 'input');
  await app.is('One  café!\u00a0x y\n');
});

it('will go back to the text from the address field', async () => {
  const app = await both('One two\n');

  clickAt('One', 'wo');
  command('k');
  await vi.waitFor(() =>
    expect(document.activeElement!.nodeName).toBe('INPUT')
  );
  clickAt('One');
  expect(app.editor.linking).toBe(false);
  expect(document.activeElement).toBe(host());
  type('!');
  await app.is('One two!\n');
});

it('will paste paragraphs as one where there can be no more', async () => {
  const app = await both('| a | b |\n| - | - |\n| One | Two |\n');

  clickAt('One');
  fire(host()!, 'paste', { clipboardData: { getData: () => ' x\n\ny' } });
  await app.is('| a | b |\n| - | - |\n| One x y | Two |\n');
});

it('will step back where it is not allowed, or has no server', async () => {
  const app = await both('One\n');

  app.page.emit('vite:ws:disconnect');
  await vi.waitFor(() => expect(message()).toContain('server is gone'));

  app.close();
  app.refuse.hello = ['No.'];
  app.mount();
  await vi.waitFor(() => expect(app.editor.denied).toBe(true));
  await vi.waitFor(() =>
    expect(document.querySelector('[data-bar]')).toBe(null)
  );
  clickAt('One');
  expect(host()).toBe(null);
});

it('will leave the page as it was when taken away', async () => {
  const app = await both('One <Note>x</Note>\n');

  clickAt('One');
  type('!');
  dispatchEvent(new Event('pagehide'));
  await app.is('One !<Note>x</Note>\n');
  app.close();
  expect(main.querySelector('[contenteditable]')).toBe(null);
});

it('will say what was typed into a paragraph that is gone', async () => {
  const app = await both('One\n\nTwo\n');

  clickAt('One');
  key('Enter');
  type('x');
  key('ArrowLeft');
  key('Enter');
  input('deleteContentBackward');
  fire(host()!, 'paste', { clipboardData: { getData: () => '' } });
  clickAt('Two');
  app.move();
  main.append('');
  await vi.waitFor(() => expect(message()).toContain('“x” was left out'));
  expect(app.source()).toBe('One\n\nTwo\n');
  expect(host()).toBe(null);
});

it('will say what was typed but not sent when its text is gone', async () => {
  const app = await both('One\n');

  clickAt('One');
  type('!');
  app.move();
  await vi.waitFor(() => expect(message()).toContain('“One!” was left out'));
});

it('will not guess where a change goes once the text is divided', async () => {
  const app = await both('One\n');

  clickAt('One');
  type(' https://a.dev x');
  void app.editor.flush();
  await Promise.resolve();
  select('dev x');
  input('deleteContentBackward');
  await vi.waitFor(() => expect(message()).toContain('was left out'));
  expect(app.source()).toBe('One https://a.dev x\n');
});

it('will keep a paragraph empty when nothing visible is put in it', async () => {
  const app = await both('One\n');

  clickAt('One');
  key('Enter');
  await app.is('One\n\n\u200b\u2060\n');

  const node = host()!.firstChild!.lastChild as Text;

  node.data = '\u200b';
  getSelection()!.collapse(node, 1);
  fire(host()!, 'input');
  type('x');
  await app.is('One\n\nx\n');
});

it('will hold hot updates while an input method writes', async () => {
  const app = await both('One\n');
  const [update] = app.page.listeners('vite:beforeUpdate') as any[];

  clickAt('One');
  expect(update()).toBe(undefined);
  fire(host()!, 'compositionstart');

  let isHeld = true;

  void update().then(() => (isHeld = false));
  await wait();
  expect(isHeld).toBe(true);
  type('x');
  await app.is('Onex\n');
  expect(isHeld).toBe(false);
});

it('will keep a space typed as an address before it becomes a link', async () => {
  const app = await both('One\n\nTwo\n');

  clickAt('One');
  type(' https://a.dev');
  void app.editor.flush();
  await Promise.resolve();
  type(' ');
  await vi.waitFor(() => expect(body()).toContain('>https://a.dev'));
  type('and');
  await app.is('One https://a.dev and\n\nTwo\n');

  clickAt('Two');
  type(' https://b.dev ');
  void app.editor.flush();
  await vi.waitFor(() => expect(body()).toContain('>https://b.dev'));
  type('and');
  await app.is('One https://a.dev and\n\nTwo https://b.dev and\n');
});

it('will finish what an input method writes before the text is left', async () => {
  const app = await both('One\n');

  clickAt('One');

  const at = host()!;

  fire(at, 'compositionstart');
  vi.spyOn(at, 'blur').mockImplementationOnce(() =>
    fire(at, 'compositionend', { data: 'に' })
  );
  app.editor.stop();
  await app.is('Oneに\n');
  expect(host()).toBe(null);
});

it('will wait for the page as long as an input method writes', async () => {
  const app = await both('One\n');

  clickAt('One');
  vi.useFakeTimers();

  try {
    app.move([[0, 0]]);
    fire(host()!, 'compositionstart');
    await vi.advanceTimersByTimeAsync(4000);
    expect(app.editor['busy']).toBe(1);
    fire(host()!, 'compositionend', { data: '' });
    await vi.advanceTimersByTimeAsync(3100);
    expect(app.editor['busy']).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

it('will change what it says after typing beside other text', async () => {
  const app = await both('One **two** three\n\n**a**\n');

  clickAt(' three');
  type('x');
  await app.editor.flush();
  key('Enter');
  type('y');
  await app.is('One **two** threex\n\ny\n\n**a**\n');

  clickAt('y');
  type(' word ');
  await app.editor.flush();
  select('word');
  command('b');
  await app.is('One **two** threex\n\ny **word**\n\n**a**\n');

  clickAt('a');
  getSelection()!.collapse(run('a').lastChild!, 0);
  type(' b');
  await app.editor.flush();
  key('Enter');
  await app.is('One **two** threex\n\ny **word**\n\n**b**\n\n**a**\n');
  expect(message()).toBe('');
});

it('will type where the text was clicked while it is redrawn', async () => {
  const app = await both('One two\n');

  clickAt('One');
  select('One');
  command('b');
  clickAt('One two');
  type('!');
  await app.is('**One** two!\n');
});

it('will go on once told that the page shows a later version', async () => {
  const app = await both('One\n');
  const [page] = run('One').dataset.edit!.split(':');

  clickAt('One');
  app.move([[0, 0]]);
  expect(app.editor['busy']).toBe(1);
  app.page.emit('expressive-edit:moved', {
    from: 'next',
    to: page,
    runs: [[0, 0]],
    blocks: [[0, 0]],
    lost: []
  });
  await Promise.resolve();
  await Promise.resolve();
  expect(app.editor['busy']).toBe(0);
});

const track = () => document.querySelector<HTMLElement>('[data-track]')!;
const handle = () => track().querySelector<HTMLElement>('[role=slider]')!;

/** Three versions of a page, on a timeline 200 wide. */
async function timeline() {
  const app = await both('One.\n');

  clickAt('One');
  type('2');
  await app.is('One.2\n');
  select('One');
  command('b');
  await app.is('**One**.2\n');
  track().getBoundingClientRect = () => new DOMRect(100, 0, 200, 32);

  return app;
}

it('will go to a version by dragging the timeline', async () => {
  const app = await timeline();
  const send = vi.spyOn(app.hot, 'send');
  const values = () =>
    ['aria-valuenow', 'aria-valuemax', 'aria-valuetext'].map((x) =>
      handle().getAttribute(x)!.replace(/,.*/, '')
    );

  expect(values()).toEqual(['2', '2', 'Bold']);
  expect(track().querySelectorAll('[data-stop]').length).toBe(3);

  fire(track(), 'pointerdown', { clientX: 210, pointerId: 1 });
  await wait();
  expect(handle().hasAttribute('data-held')).toBe(true);
  expect(values()).toEqual(['1', '2', 'Typing']);

  for (const clientX of [290, 190, 90, 80])
    fire(track(), 'pointermove', { clientX });
  await app.is('One.\n');
  expect(send.mock.calls.flatMap(([, x]: any) => x.to ?? [])).toEqual([1, 0]);

  fire(track(), 'pointermove', { clientX: 900 });
  fire(track(), 'lostpointercapture');
  fire(track(), 'pointermove', { clientX: 100 });
  await app.is('**One**.2\n');
  expect(handle().hasAttribute('data-held')).toBe(false);
  expect(host()).toBeTruthy();
});

it('will go to a version from the keyboard', async () => {
  const app = await timeline();
  const press = (name: string) => key(name, {}, handle());

  press('Home');
  await app.is('One.\n');
  press('ArrowRight');
  await app.is('One.2\n');
  press('End');
  await app.is('**One**.2\n');
  press('ArrowDown');
  await app.is('One.2\n');
  expect(press('ArrowUp').defaultPrevented).toBe(true);
  await app.is('**One**.2\n');
  expect(press('a').defaultPrevented).toBe(false);
});

it('will show the last version there is once typing takes the place of others', async () => {
  const app = await timeline();

  app.editor.undo(-2);
  await app.is('One.\n');
  clickAt('One');
  type('3');
  app.editor.slide('to', 2);
  await app.is('One.3\n');
  expect(message()).toBe('');
});

it('will keep to the file whose timeline is held, until let go', async () => {
  const app = await both('One.\n', { others: { 'b.mdx': 'Two.\n' } });

  clickAt('One');
  type('1');
  await app.is('One.1\n');
  clickAt('Two');
  type('2');
  await app.is('Two.2\n', 'b.mdx');
  track().getBoundingClientRect = () => new DOMRect(100, 0, 200, 32);

  fire(track(), 'pointerdown', { clientX: 100, button: 2 });
  expect(app.editor.goal).toBe(undefined);
  fire(track(), 'pointerdown', { clientX: 100, pointerId: 1 });
  await app.is('Two.\n', 'b.mdx');
  key('Escape');
  await wait(20);
  fire(track(), 'pointermove', { clientX: 300 });
  await app.is('Two.2\n', 'b.mdx');
  await app.is('One.1\n');

  key('Escape');
  await wait(20);
  expect(track()).toBe(null);
  fire(document, 'lostpointercapture');
  app.editor.enter();
  await wait(20);
  expect(handle().hasAttribute('data-held')).toBe(false);
});

it('will say when a version cannot be shown', async () => {
  const app = await timeline();

  app.refuse.travel = ['No.'];
  app.editor.slide('to', 0);
  await vi.waitFor(() => expect(message()).toBe('No.'));
  expect(handle().getAttribute('aria-valuenow')).toBe('2');
});

it('will tell the time of a version, and the day if not today', async () => {
  const app = await timeline();
  const { files } = app.editor;
  const tip = () => handle().querySelector('small')!.textContent!;
  const day = 24 * 60 * 60 * 1000;
  const when = (time: number, date = {}) =>
    new Date(time).toLocaleString([], {
      ...date,
      hour: 'numeric',
      minute: '2-digit'
    });

  expect(tip()).toBe(when(files[0]!.versions[2]!.time));
  app.editor.files = files.map((x) => ({
    ...x,
    versions: x.versions.map((y) => ({ ...y, time: y.time - 40 * day }))
  }));
  await vi.waitFor(() =>
    expect(tip()).toBe(
      when(files[0]!.versions[2]!.time - 40 * day, {
        month: 'short',
        day: 'numeric'
      })
    )
  );
  app.editor.files = files.map((x) => ({
    ...x,
    at: 21,
    versions: Array(22).fill(x.versions[0])
  }));
  await vi.waitFor(() => expect(track().hasAttribute('data-dense')).toBe(true));
});

it('will keep what is being selected while the text is redrawn', async () => {
  const app = await both('One two three.\n');

  clickAt('One', 'two');
  type('X');
  select('One');
  command('b');
  type('1');

  fire(run('two'), 'pointerdown');
  await vi.waitFor(() => expect(body()).toContain('<strong>One</strong>'));
  await wait(20);

  const node = run('two').lastChild!;

  getSelection()!.setBaseAndExtent(node, 1, node, 4);
  await wait(20);
  expect(getSelection()!.toString()).toBe('Xtw');
  expect(body()).not.toContain('1');

  fire(document, 'pointerup');
  await app.is('**1** Xtwo three.\n');
  expect(getSelection()!.isCollapsed).toBe(false);

  command('b');
  fire(run('two'), 'pointerdown');
  await vi.waitFor(() => expect(body()).toContain('<strong>Xtw</strong>'));
  await wait(20);
  getSelection()!.removeAllRanges();
  type('2');
  fire(document, 'pointerup');
  await app.is('**1** **2**o three.\n');
});

it.each([
  ['let go', () => fire(document, 'pointerup')],
  ['cancelled', () => fire(document, 'pointercancel')],
  ['a menu', () => fire(document, 'contextmenu')],
  ['another press', () => fire(document.body, 'pointerdown')],
  ['a key', () => key('F5')]
])('will go on after a press ends by %s', async (_, end) => {
  const app = await both('One two.\n');

  clickAt('One', 'two');
  select('One');
  command('b');
  type('1');
  fire(run('two'), 'pointerdown');
  await vi.waitFor(() => expect(body()).toContain('<strong>One</strong>'));
  await wait(20);
  key('Shift');
  expect(body()).not.toContain('1');
  end();
  await app.is('**1** two.\n');
});

it('will type where the text was clicked after what was typed before it', async () => {
  const app = await both('One two three.\n');

  clickAt('One', 'two');
  select('One');
  command('b');
  type('Longer');
  clickAt('three', '.');
  type('!');
  await app.is('**Longer** two three!.\n');
});

const ends = () =>
  [...track().querySelectorAll('[role=slider]')].map((x) =>
    x.getAttribute('aria-valuetext')!.replace(/,.*/, '')
  );
const output = () =>
  document.querySelector('[data-changes] output')?.textContent;
const settled = (editor: Editor) =>
  vi.waitFor(() => expect((editor as any).busy).toBe(0), 2000);

/** Compares what was typed since the page opened with the last save. */
async function compared(source = 'One.\n\nTwo.\n', others = {}) {
  const app = await both(source, { others });

  clickAt('One');
  type('1');
  await app.is(source.replace('One.', 'One.1'));
  button('Diff').click();
  await vi.waitFor(() => expect(output()).toBe('1 change'));
  await settled(app.editor);
  track().getBoundingClientRect = () => new DOMRect(100, 0, 100, 32);

  return app;
}

it('will show what changed since the last save, and the page again', async () => {
  const { editor, is } = await compared();

  expect(body()).toContain('<mdx-ins>1</mdx-ins>');
  expect(ends()).toEqual(['Page opened', 'Typing']);
  expect(host()).toBe(null);
  expect(button('Diff').getAttribute('aria-pressed')).toBe('true');

  key('Escape');
  await is('One.1\n\nTwo.\n');
  expect(output()).toBe(undefined);
  expect(body()).toBe('<p>One.1</p><p>Two.</p>');
  expect(editor.active).toBe(true);
});

it('will move either end of a diff, and undo in it', async () => {
  const { editor, source } = await compared();
  const [from, to] = track().querySelectorAll<HTMLElement>('[role=slider]');

  key('ArrowRight', {}, from);
  await vi.waitFor(() => expect(ends()).toEqual(['Typing', 'Typing']));
  await settled(editor);
  expect(output()).toBe('No changes');

  key('Home', {}, to);
  await vi.waitFor(() => expect(output()).toBe('1 change'));
  await settled(editor);
  expect(ends()).toEqual(['Typing', 'Page opened']);
  expect(body()).toContain('<mdx-del>1</mdx-del>');

  fire(from!, 'pointerdown', { clientX: 200, pointerId: 1 });
  expect(from!.hasAttribute('data-held')).toBe(false);
  await wait();
  expect(from!.hasAttribute('data-held')).toBe(true);
  fire(track(), 'pointermove', { clientX: 90 });
  fire(track(), 'lostpointercapture');
  await vi.waitFor(() => expect(output()).toBe('No changes'));
  await settled(editor);
  expect(ends()).toEqual(['Page opened', 'Page opened']);

  button('Undo').click();
  editor.undo(-1);
  editor.undo(1);
  await vi.waitFor(() => expect(output()).toBe('1 change'));
  await settled(editor);
  expect(ends()).toEqual(['Page opened', 'Typing']);

  button('Discard').click();
  await vi.waitFor(() => expect(output()).toBe('No changes'));
  await settled(editor);
  button('Done').click();
  await vi.waitFor(() => expect(source()).toBe('One.\n\nTwo.\n'));
  expect(editor.active).toBe(false);
});

it('will count what changed, or say that it cannot be seen', async () => {
  const app = await both('One.\n\nTwo.\n');

  app.editor.diff();
  await vi.waitFor(() => expect(output()).toBe('No changes'));
  await settled(app.editor);
  await app.write('One!\n\nTwo!\n');
  await vi.waitFor(() => expect(ends()[1]).toBe('Changed on disk'));
  app.editor.slide('from', 0);
  await vi.waitFor(() => expect(output()).toBe('2 changes'));
  await settled(app.editor);
  await app.write('One.\n\n\nTwo.\n');
  await vi.waitFor(() => expect(output()).toBe('No visible changes'));
});

it('will edit what is clicked in a diff, where it was', async () => {
  const app = await compared('One.\n\nTwo.\n\nThree four.\n');
  const scroll = vi.spyOn(window, 'scrollBy').mockReturnValue();

  vi.spyOn(Range.prototype, 'getBoundingClientRect').mockImplementation(
    () => new DOMRect(0, app.editor.compared ? 70 : 100, 0, 20)
  );

  clickAt('Three', ' four');
  await app.is('One.1\n\nTwo.\n\nThree four.\n');
  expect(scroll).toBeCalledWith({ top: 30, behavior: 'instant' });
  await vi.waitFor(() => expect(host()?.textContent).toBe('Three four.'));
  type('!');
  await app.is('One.1\n\nTwo.\n\nThree! four.\n');
});

it('will leave a diff at a click on what was removed, or without a place', async () => {
  const app = await both('One.\n\nTwo.\n');
  await app.write('One.\n');
  await vi.waitFor(() => expect(app.editor.files[0]!.at).toBe(1));
  app.editor.diff();
  await vi.waitFor(() => expect(output()).toBe('No changes'));
  await settled(app.editor);
  app.editor.slide('from', 0);
  await vi.waitFor(() => expect(output()).toBe('1 change'));
  await settled(app.editor);
  clickAt('Two');
  await app.is('One.\n');
  expect(host()).toBe(null);

  app.editor.diff();
  await vi.waitFor(() => expect(output()).toBe('No changes'));
  await settled(app.editor);
  caret = null;
  click(run('One'));
  await app.is('One.\n');
  await vi.waitFor(() => expect(host()?.textContent).toBe('One.'));
});

it('will follow a diff only on its page', async () => {
  const app = await compared('One.\n\nTwo.\n', { 'b.mdx': 'Else.\n' });
  const { compared: now } = app.editor;

  app.page.emit('expressive-edit:compared', null);
  expect(app.editor.compared).toBe(undefined);
  app.page.emit('expressive-edit:compared', {
    ...now,
    file: 'c.mdx',
    page: 'elsewhere'
  });
  expect(app.editor.compared).toBe(undefined);
  app.page.emit('expressive-edit:compared', now);
  expect(app.editor.compared).toEqual(now);
  app.page.emit('expressive-edit:compared', { ...now, page: 'next' });
  expect(app.editor.compared!.page).toBe('next');
});

it('will look for commits again when the window is back in focus', async () => {
  const app = await open('One.\n');
  const send = vi.spyOn(app.hot, 'send');
  const asked = () => send.mock.calls.map(([, data]: any) => data.do);

  fire(window, 'focus');
  expect(asked()).toEqual([]);
  app.editor.enter();
  app.editor.diff();
  await vi.waitFor(() => expect(output()).toBe('No changes'));
  await settled(app.editor);
  send.mockClear();
  fire(window, 'focus');
  await vi.waitFor(() => expect(asked()).toEqual(['compare']));
});

it('will close a diff once its page is left', async () => {
  const navigation = new EventTarget();

  vi.stubGlobal('navigation', navigation);

  const { editor, hot } = await compared();
  const send = vi.spyOn(hot, 'send');

  fire(navigation, 'currententrychange');
  expect(send).not.toBeCalled();
  vi.stubGlobal('location', { pathname: '/elsewhere' });
  fire(navigation, 'currententrychange');
  await vi.waitFor(() => expect(editor.compared).toBe(undefined));
});

it('will say why a diff cannot be shown', async () => {
  const app = await both('One.\n');

  app.refuse.compare = ['Not now.'];
  app.editor.diff();
  await vi.waitFor(() => expect(message()).toBe('Not now.'));
  expect(output()).toBe(undefined);
});

it('will draw what is selected, also from the address field', async () => {
  const app = await both('One two.\n');
  const drawn = () =>
    document.querySelectorAll('[data-mdx-highlights] path').length;

  vi.spyOn(Range.prototype, 'getClientRects').mockReturnValue([
    new DOMRect(0, 0, 50, 20)
  ] as any);
  clickAt('One', ' two');
  await vi.waitFor(() => expect(host()).not.toBe(null));
  expect(drawn()).toBe(0);
  select('two');
  fire(document, 'selectionchange');
  await vi.waitFor(() => expect(drawn()).toBe(1));
  button('Link').click();
  getSelection()!.removeAllRanges();
  await wait(50);
  expect(drawn()).toBe(1);
  app.editor.leave();
  await settled(app.editor);
  select('One');
  fire(document, 'selectionchange');
  await wait(50);
  expect(drawn()).toBe(0);
  app.close();
  expect(document.querySelector('[data-mdx-highlights]')).toBe(null);
});

it('will not edit in a diff what the page has no more', async () => {
  const app = await compared();

  await app.write('Zero.\n\nTwo.\n');
  await vi.waitFor(() =>
    expect(app.editor.compared!.stops.at(-1)!.label).toBe('Last save')
  );
  app.editor.slide('to', 9);
  await vi.waitFor(() => expect(ends()[1]).toBe('Last save'));
  await settled(app.editor);
  clickAt('Zero');
  await app.is('One.1\n\nTwo.\n');
  expect(output()).toBe(undefined);
  expect(host()).toBe(null);
});

it('will show commits, and go on without them once the diff is closed', async () => {
  const app = await compared();
  const { compared: now } = app.editor;
  const first = { id: 'abc', label: 'First', time: 0, commit: 'abc' };

  const open = async () => {
    app.page.emit('expressive-edit:compared', {
      ...now,
      stops: [first, ...now!.stops],
      from: 'abc'
    });
    await vi.waitFor(() => expect(ends()[0]).toBe('First'));
  };

  await open();
  expect(track().querySelector('[data-stop=commit]')).not.toBe(null);

  app.editor.slide('from', 1);
  app.editor.slide('from', 2);
  app.page.emit('expressive-edit:compared', null);
  await settled(app.editor);
  expect(app.editor.files[0]!.at).toBe(1);

  await open();
  app.editor.slide('from', 2);
  app.editor.slide('to', 1);
  app.page.emit('expressive-edit:compared', null);
  await settled(app.editor);
  expect(app.editor.files[0]!.at).toBe(0);
});

it('will draw nothing once what was linked is gone', async () => {
  const app = await both('One.\n\nTwo.\n');

  clickAt('Two');
  await vi.waitFor(() => expect(host()).not.toBe(null));
  select('Two');
  fire(document, 'selectionchange');
  button('Link').click();
  await vi.waitFor(() => expect(app.editor.linking).toBeTruthy());
  main.replaceChildren();
  await wait(50);
  expect(document.querySelector('[data-mdx-highlights] path')).toBe(null);
});

it('will turn the mode on at a click in a diff from outside it', async () => {
  const app = await open('One.\n\nTwo.\n');

  app.editor.diff();
  await vi.waitFor(() => expect(app.editor.compared).toBeTruthy());
  await settled(app.editor);
  clickAt('Two', '', { ctrlKey: true });
  await vi.waitFor(() => expect(host()?.textContent).toBe('Two.'));
  expect(app.editor.active).toBe(true);
});

it('will edit nothing in a page that a diff opens on', async () => {
  const app = await both('One.\n\nTwo.\n');

  app.editor.diff();
  clickAt('Two');
  await vi.waitFor(() => expect(output()).toBe('No changes'));
  await settled(app.editor);
  expect(host()).toBe(null);

  app.editor.diff();
  await settled(app.editor);
  clickAt('Two');
  await vi.waitFor(() => expect(host()).not.toBe(null));
  type('2');
  await app.is('One.\n\nTwo.2\n');
  await app.editor['server'].ask({ do: 'compare', file: 'page.mdx' });
  await vi.waitFor(() => expect(output()).toBe('1 change'));
  expect(host()).toBe(null);
  expect(app.editor.editing).toBe(false);
});

it('will leave a diff at a click before it is told of it', async () => {
  const app = await compared();

  app.page.emit('expressive-edit:compared', null);
  clickAt('One');
  await app.is('One.1\n\nTwo.\n');
  await vi.waitFor(() => expect(host()?.textContent).toBe('One.1'));
  type('2');
  await app.is('One.21\n\nTwo.\n');
});

it('will edit the text clicked, not the same text elsewhere', async () => {
  const app = await compared('One.\n\nTwo.\n\nTwo.\n');

  await app.write('Two.\n\nTwo.\n');
  await vi.waitFor(() =>
    expect(app.editor.compared!.stops.at(-1)!.label).toBe('Last save')
  );
  app.editor.slide('to', 9);
  await vi.waitFor(() => expect(ends()[1]).toBe('Last save'));
  await settled(app.editor);
  caret = document.createRange();
  caret.setStart(runs().at(-1)!.firstChild!, 3);
  click(runs().at(-1)!);
  await app.is('One.1\n\nTwo.\n\nTwo.\n');
  expect(host()).toBe(null);
});

it('will close a diff on leaving the mode', async () => {
  const app = await compared();

  button('Done').click();
  await app.is('One.1\n\nTwo.\n');
  expect(app.editor.compared).toBe(undefined);
});

it('will close a diff when a router tells late that its page is left', async () => {
  const { editor, show } = await compared('One.\n\nTwo.\n', {
    'b.mdx': 'Else.\n'
  });

  await show('b.mdx');
  vi.stubGlobal('location', { pathname: '/elsewhere' });
  await vi.waitFor(() => expect(editor.compared).toBe(undefined));
});

it('will move a handle only when it is dragged', async () => {
  const { editor } = await compared();
  const [from] = track().querySelectorAll('[role=slider]');

  fire(from!, 'pointerdown', { clientX: 190, pointerId: 1 });
  expect(editor.goal).toBe(undefined);
  editor.undo(-9);
  expect(editor.goal).toBe(undefined);
});

it('will draw again when the page changes or something moves', async () => {
  const app = await compared();
  let left = 0;
  const drawn = () =>
    document.querySelector('[data-mdx-highlights] path')?.getAttribute('d');

  vi.spyOn(Range.prototype, 'getClientRects').mockImplementation(
    () => [new DOMRect(left, 0, 50, 20)] as any
  );

  for (const move of [
    () => fire(document, 'transitionend'),
    () => fire(main, 'load'),
    () => fire(main, 'scroll'),
    () => fire(document, 'selectionchange'),
    () => main.append('More')
  ]) {
    await wait(40);

    const before = drawn();

    left += 10;
    move();
    await vi.waitFor(() => expect(drawn()).not.toBe(before));
  }

  await wait(40);

  const draw = vi.spyOn(app.editor as any, 'highlights');

  left += 10;
  fire(document, 'transitionend');
  await wait(80);
  expect(draw).toBeCalledTimes(1);
});

it('will go on at the end of a changed text', async () => {
  const app = await compared();

  clickAt('1');
  await app.is('One.1\n\nTwo.\n');
  await vi.waitFor(() => expect(host()).not.toBe(null));
  type('2');
  await app.is('One.12\n\nTwo.\n');
});

it('will edit nothing where the file changed as it was clicked', async () => {
  const app = await compared();

  clickAt('Two');
  void app.write('One.\n\nThree.\n');
  await app.is('One.1\n\nThree.\n');
  expect(app.editor.compared).toBe(undefined);
  expect(host()).toBe(null);
});

it('will add a block after the one pointed at', async () => {
  const app = await both('- One.\n- Two.\n\nThree.\n');

  expect(plus().hasAttribute('data-open')).toBe(false);
  fire(run('One').parentElement!, 'pointerover');
  expect(plus().hasAttribute('data-open')).toBe(true);
  plus().click();
  await vi.waitFor(() => expect(menu()).not.toBe(null));
  expect(plus().getAttribute('aria-expanded')).toBe('true');
  const near = (app.editor as any).near;
  fire(run('Three'), 'pointerover');
  expect((app.editor as any).near).toBe(near);

  find('HEAD');
  await wait();
  expect(options()).toEqual(['Heading', 'Subheading']);
  choose('ArrowUp');
  await wait();
  choose('Enter');
  await app.is(`- One.\n- Two.\n\n### ${BLANK}\n\nThree.\n`);
  expect(menu()).toBe(null);
  expect(host()!.tagName).toBe('H3');
  type('Next');
  await app.is('- One.\n- Two.\n\n### Next\n\nThree.\n');
});

it('will add a block from the bar, its text selected', async () => {
  const app = await both('One.\n\nTwo.\n');

  const shown = vi.spyOn(HTMLElement.prototype, 'scrollIntoView');

  button('Add a block').click();
  await vi.waitFor(() => expect(menu()).not.toBe(null));
  fire(menu()!.querySelectorAll('[role=option]')[7]!, 'pointermove');
  await wait();
  (menu()!.querySelector('[aria-selected=true]') as HTMLElement).click();
  await app.is(`One.\n\nTwo.\n\n${TABLE}\n`);
  expect(String(getSelection())).toBe('Name');
  expect(app.editor.editing).toBe(true);
  expect(shown).toHaveBeenLastCalledWith({ block: 'nearest' });
  expect(shown.mock.contexts.at(-1)).toBe(host());

  clickAt('One');
  button('Add a block').click();
  await vi.waitFor(() => expect(menu()).not.toBe(null));
  choose('Enter');
  await app.is(`One.\n\n${BLANK}\n\nTwo.\n\n${TABLE}\n`);
});

it('will add code as it was typed', async () => {
  const app = await both('One.\n');

  button('Add a block').click();
  await vi.waitFor(() => expect(menu()).not.toBe(null));
  find('snippet');
  await wait();
  choose('Enter');
  await vi.waitFor(() => expect(field('textarea')).not.toBe(null));
  field('textarea').value = '  a\n';
  field().value = ' ts ';
  key('a', {}, field('textarea'));
  key('Enter', {}, field('textarea'));
  expect(menu()).not.toBe(null);
  key('Enter', { metaKey: true }, field('textarea'));
  await app.is(`One.\n\n\`\`\`ts\n  a\n\`\`\`\n\n${BLANK}\n`);

  button('Add a block').click();
  await vi.waitFor(() => expect(menu()).not.toBe(null));
  find('code');
  await wait();
  choose('Enter');
  await vi.waitFor(() => expect(field('textarea')).not.toBe(null));
  key('Escape', {}, field('textarea'));
  await wait();
  expect(menu()).toBe(null);
});

it('will open the menu at a slash in an empty paragraph', async () => {
  const app = await both('One.\n');

  clickAt('One');
  type('/');
  input('insertParagraph');
  type('/');
  await vi.waitFor(() => expect(menu()).not.toBe(null));
  find('list');
  await wait();
  choose('Tab');
  choose('ArrowDown');
  await wait();
  choose('Enter');
  await app.is(`One./\n\n1. ${BLANK}\n`);

  type('/');
  await vi.waitFor(() => expect(menu()).not.toBe(null));
  choose('/');
  await app.is('One./\n\n1. /\n');

  plus().click();
  await vi.waitFor(() => expect(menu()).not.toBe(null));
  choose('/');
  await wait(400);
  expect(menu()).toBe(null);
  expect(app.source()).toBe('One./\n\n1. /\n');
});

it('will close the menu where it was opened, at Escape, or for a click elsewhere', async () => {
  const app = await both('One.\n\nTwo.\n');
  const isOpen = async (wanted: boolean) => {
    await wait();
    expect(!!menu()).toBe(wanted);
  };

  clickAt('One');
  expect(plus().hasAttribute('data-open')).toBe(true);

  for (const close of [
    () => plus().click(),
    () => button('Add a block').click(),
    () => choose('Escape'),
    () => key('Escape', {}, document.body),
    () => clickAt('One')
  ]) {
    plus().click();
    await isOpen(true);
    close();
    await isOpen(false);
    expect(host()!.textContent).toBe('One.');
    expect(document.activeElement).toBe(host());
  }

  plus().click();
  await isOpen(true);
  await app.show('page.mdx');
  expect(document.activeElement).toBe(field());
  find('nothing');
  await wait();
  expect(fire(plus(), 'mousedown').defaultPrevented).toBe(true);
  expect(fire(menu()!, 'mousedown').defaultPrevented).toBe(true);
  expect(fire(field(), 'mousedown').defaultPrevented).toBe(false);
  expect(menu()!.textContent).toBe('Nothing by that name');
  choose('ArrowDown');
  choose('Enter');
  await isOpen(true);
  clickAt('Two');
  await isOpen(false);
  expect(host()!.textContent).toBe('Two.');
  expect(app.source()).toBe('One.\n\nTwo.\n');
});

it('will offer a component only where the page has it', async () => {
  await both('One.\n');
  const { provide } = await import('./components');

  for (const has of [true, false]) {
    provide(has ? { Steps: 'ol' } : {});
    button('Add a block').click();
    await vi.waitFor(() => expect(menu()).not.toBe(null));
    expect(options().includes('Steps')).toBe(has);
    choose('Escape');
    await wait();
  }
});

it('will say why a block was not added', async () => {
  const app = await both('One.\n\nTwo.\n');
  const add = async () => {
    fire(run('Two'), 'pointerover');
    plus().click();
    await vi.waitFor(() => expect(menu()).not.toBe(null));
  };

  await add();
  app.refuse.apply = ['stale', "A block can't go here."];
  choose('Enter');
  await vi.waitFor(() => expect(message()).toBe("A block can't go here."));

  await add();
  app.move([[0, 0]]);
  choose('Enter');
  await vi.waitFor(() => expect(message()).toContain('try again'));
  expect(app.source()).toBe('One.\n\nTwo.\n');
});

it('will put the menu above what it is opened from where there is more room', async () => {
  let resized!: () => void;

  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(run: () => void) {
        resized = run;
      }
      observe() {}
      disconnect() {}
    }
  );
  await both('One.\n');

  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(300);
  const at = vi.spyOn(plus(), 'getBoundingClientRect');

  fire(run('One'), 'pointerover');

  for (const [top, wanted] of [
    [600, 'auto'],
    [100, '134px']
  ] as const) {
    at.mockReturnValue({ left: 9, top, bottom: top + 26 } as DOMRect);
    plus().click();
    await vi.waitFor(() => expect(menu()).not.toBe(null));
    expect(menu()!.style.top).toBe(wanted);
    menu()!.style.top = '';
    resized();
    expect(menu()!.style.top).toBe(wanted);
    choose('Escape');
    await wait();
  }
});

const opened = () => vi.waitFor(() => expect(menu()).not.toBe(null));

it('will keep what is typed before a block is there to take it', async () => {
  const app = await both('One.\n');

  button('Add a block').click();
  await opened();
  choose('Enter');
  const other = main.appendChild(document.createElement('input'));
  expect(key('a', {}, other).defaultPrevented).toBe(false);
  await wait();
  for (const x of ['a', 'Shift', 'b', 'c', 'Backspace', 'Enter', 'd'])
    key(x, {}, document.body);
  expect(key('c', { ctrlKey: true }, document.body).defaultPrevented).toBe(
    false
  );
  await app.is('One.\n\nab\n\nd\n');

  button('Add a block').click();
  await opened();
  app.refuse.apply = ['no'];
  choose('Enter');
  await wait();
  key('x', {}, document.body);
  await vi.waitFor(() => expect(message()).toBe('no'));
  await wait(400);
  expect(app.source()).toBe('One.\n\nab\n\nd\n');
});

it('will find a block by what is typed straight after a slash', async () => {
  const app = await both('One.\n');

  clickAt('One');
  input('insertParagraph');
  type('/head');
  input('insertParagraph');
  type('Title');
  await app.is('One.\n\n## Title\n');

  input('insertParagraph');
  type('/a/');
  await vi.waitFor(() => expect(field().value).toBe('a/'));
  choose('Escape');

  type('/x');
  input('deleteContentBackward');
  type('//');
  await app.is('One.\n\n## Title\n\n/\n');
});

it('will not carry a selection over to other text at undo', async () => {
  const app = await both('One.\n\nTwo.\n');

  clickAt('Two');
  plus().click();
  await opened();
  find('table');
  await wait();
  choose('Enter');
  await app.is(`One.\n\nTwo.\n\n${TABLE}\n`);
  command('z');
  await app.is('One.\n\nTwo.\n');
  expect(getSelection()!.isCollapsed).toBe(true);
});

it('will add a block after what was typed before it was chosen', async () => {
  const app = await both('One.\n');

  clickAt('One');
  input('insertParagraph');
  type('x');
  plus().click();
  await app.is('One.\n\nx\n');
  input('insertParagraph');
  type('y');
  app.editor.choose('h2');
  await app.is(`One.\n\nx\n\ny\n\n## ${BLANK}\n`);
});

it('will add a block to a page whose file changed while the menu was open', async () => {
  const app = await both('One.\n');

  button('Add a block').click();
  await opened();
  await app.write('One.\n\nTwo.\n');
  expect(menu()).not.toBe(null);
  find('head');
  await wait();
  expect(choose('Enter', { isComposing: true }).defaultPrevented).toBe(false);
  choose('Enter');
  await app.is(`One.\n\nTwo.\n\n## ${BLANK}\n`);
});

it('will close the menu when its page is left', async () => {
  const app = await open('One.\n', { others: { 'next.mdx': 'Next.\n' } });

  await app.show('page.mdx');
  app.editor.enter();
  await wait();
  button('Add a block').click();
  await opened();
  await app.show('next.mdx');
  await vi.waitFor(() => expect(menu()).toBe(null));
});

it('will not lose code to a click elsewhere, and give the bar its focus back', async () => {
  await both('One.\n');

  button('Add a block').click();
  await opened();
  find('code');
  await wait();
  choose('Enter');
  await vi.waitFor(() => expect(field('textarea')).not.toBe(null));
  field('textarea').value = 'a';
  clickAt('One');
  await wait();
  expect(menu()).not.toBe(null);
  key('Escape', {}, field('textarea'));
  expect(document.activeElement).toBe(button('Add a block'));
});

it('will open the menu before it is told of the version shown', async () => {
  const app = await both('One.\n');

  app.move([[0, 0]]);
  button('Add a block').click();
  await opened();
  expect(app.editor.shownFile()!.file).toBe('page.mdx');
});
