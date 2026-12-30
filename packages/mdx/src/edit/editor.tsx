import { Component } from '@expressive/mvc';

import { BLANK } from './blank';
import { Connection, type Hot } from './connection';
import type { Op, Point, Tag } from './markdown';
import {
  all,
  hostOf,
  idOf,
  lockedIn,
  nodeOf,
  placeOf,
  spotAt,
  spotOf,
  TAG,
  textOf,
  visible,
  type Place,
  type Spot
} from './page';
import type { Moved, Status } from './protocol';
import { Enter, isMac, Popover, Tools, TOOLS } from './views';

const PLACE = 'expressive-edit:bar';
const MODE = 'expressive-edit:mode';
const CONTROLS = 'button, summary, input, select, textarea, video, audio';
const PROSE = 'p, h1, h2, h3, h4, h5, h6, li, td, th';
const FIELDS = 'input, textarea, select, [contenteditable]';
const PAUSE = 250;

const say = (error: string | void) =>
  error == 'stale'
    ? 'The page changed meanwhile - try again.'
    : (error ?? '');
const within = (at: number, size: number, room: number) =>
  Math.max(8, Math.min(room - size - 8, at));

/** Typing the file doesn't have yet. */
interface Draft {
  text: string;
  /** What the file has. */
  was: string;
  /** What the server was asked to write, and where the run began in its block. */
  sent?: { text: string; block: string; start: number };
  /** Not to be sent as it is: it was refused, or ends in a space the file can't have. */
  held?: boolean;
  error?: string;
}

interface Selected {
  block: string;
  anchor: Place;
  focus: Place;
}

/** Edits the page's prose in place: any of it while `active`, one click away. What it changes is kept by the dev server until saved. */
export class Editor extends Component {
  hot: Hot = undefined!;

  files: Status[] = [];
  marks: string[] = [];
  active = false;
  /** The caret is in a block. */
  editing = false;
  /** Text is selected, or the caret is in a link. */
  isPicked = false;
  /** The mouse is choosing it. */
  pressing = false;
  hasProse = false;
  linking = false;
  message = '';
  at?: { x: number; y: number } = recall();

  private server!: Connection;
  private selected?: Selected;
  private host?: HTMLElement;
  bar?: HTMLElement;
  popover?: HTMLElement;
  private drafts = new Map<string, Draft>();
  private work: Promise<unknown> = Promise.resolve();
  /** Changes that will redraw the text. What is typed meanwhile is for `later`. */
  private busy = 0;
  private later: (() => void)[] = [];
  private timer?: ReturnType<typeof setTimeout>;
  private waiting = new Set<() => void>();
  private pages = '';
  private composing = false;

  protected new() {
    const events = new AbortController();
    const { signal } = events;
    const on = (type: string, handler: (event: any) => void) =>
      document.addEventListener(type, handler, { capture: true, signal });

    on('click', (event) => this.click(event));
    on('keydown', (event) => this.press(event));
    on('beforeinput', (event) => this.input(event));
    on('input', (event) => this.composed(event));
    on('compositionstart', ({ target }) => {
      this.composing = this.isInside(target);
    });
    on('compositionend', (event) => {
      this.composing = false;
      this.composed(event);
    });
    on('paste', (event) => this.paste(event));
    on('dragstart', (event) => {
      if (this.isInside(event.target)) event.preventDefault();
    });
    on('selectionchange', () => this.track());
    on('pointerdown', ({ target }) => {
      this.pressing = this.isInside(target);
    });
    on('pointerup', () => {
      this.pressing = false;
    });
    on('scroll', () => this.float());
    addEventListener('resize', () => (this.float(), this.fit()), { signal });

    this.server = new Connection(this.hot);

    const unlisten = this.server.listen({
      moved: (data) => this.moved(data),
      status: (status) => {
        const others = this.files.filter((x) => x.file != status.file);
        this.files = [...others, status];
      }
    });
    const observer = new MutationObserver((records) => {
      const isOurs = ({ target }: MutationRecord) =>
        target instanceof Element && target.closest('[data-editor]');

      if (!records.every(isOurs)) this.settle();
    });

    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['data-edit']
    });

    this.get(({ isPicked, linking }) => {
      if (isPicked || linking) requestAnimationFrame(() => this.float());
    });

    if (sessionStorage.getItem(MODE)) this.enter();
    this.settle();

    return () => {
      events.abort();
      observer.disconnect();
      unlisten();
      clearTimeout(this.timer);
      document.documentElement.removeAttribute('data-editing');
    };
  }

  private moved(data: Moved) {
    if (this.selected)
      this.selected.block = this.server.latest(this.selected.block, 'blocks');

    for (const [id, draft] of [...this.drafts]) {
      const now = this.runNow(id);
      const block =
        draft.sent && this.server.latest(draft.sent.block, 'blocks');

      if (now == id) continue;

      this.drafts.delete(id);

      if (now) this.drafts.set(now, draft);
      else if (block && block == this.selected?.block)
        this.respell(draft, data.to);
      else if (draft.text.trim() != (draft.sent?.text ?? draft.was).trim())
        this.lose(draft.text);
    }
  }

  private lose(text: string) {
    this.message = `This text changed in the file, so “${text.slice(0, 60)}” was left out.`;
  }

  /** Goes on typing where the text was divided into other runs, as by an address in it becoming a link. */
  private async respell({ text, sent }: Draft, page: string) {
    const { text: was, start } = sent!;
    let head = 0;
    let tail = 0;

    while (head < was.length && was[head] == text[head]) head++;
    while (
      tail < Math.min(was.length, text.length) - head &&
      was.at(-1 - tail) == text.at(-1 - tail)
    )
      tail++;

    if (text != was)
      this.later.unshift(() => {
        this.select(
          { offset: start + head, after: true },
          { offset: start + was.length - tail }
        );
        this.put(text.slice(head, text.length - tail));
      });

    this.busy++;
    await this.rendered(page);
    this.resume();
  }

  private runNow(id: string) {
    return this.server.latest(id, 'runs');
  }

  private runOf(el: HTMLElement) {
    const { page, run } = idOf(el);
    return this.runNow(`${page}:${run}`);
  }

  /** The runs being edited, by what the page calls them. */
  private current() {
    const block = this.selected?.block;

    if (!block) return [];

    const found = all().filter(
      (el) => this.server.latest(idOf(el).block, 'blocks') == block
    );
    const last = found.at(-1);

    return found.filter((el) => idOf(el).block == idOf(last!).block);
  }

  private isInside(target: unknown) {
    return target instanceof Node && !!this.host?.contains(target);
  }

  /** Puts typing, the caret and what is editable back after the page renders. */
  private settle() {
    if (this.composing) return;

    const pages = [...new Set(all().map((el) => idOf(el).page))];

    this.hasProse = pages.length > 0;

    if (pages.join() != this.pages) {
      this.pages = pages.join();
      void this.server.ask({ do: 'hello', pages });
    }

    if (this.drafts.size)
      for (const el of all()) {
        const draft = this.drafts.get(this.runOf(el));

        if (draft && textOf(el) != draft.text)
          nodeOf(el).data = visible(draft.text);
      }

    if (this.selected) this.restore();
    for (const check of [...this.waiting]) check();
  }

  /** Waits for the page to render a version of a file. */
  private rendered(page: string) {
    return new Promise<void>((done) => {
      const check = () => {
        if (all().some((el) => idOf(el).page == page)) finish();
      };
      const finish = () => {
        clearTimeout(timer);
        this.waiting.delete(check);
        done();
      };
      const timer = setTimeout(finish, 3000);

      this.waiting.add(check);
      check();
    });
  }

  /** Lets typing go on once the text is redrawn. */
  private resume() {
    this.busy--;
    this.restore();
    this.track();

    while (!this.busy && this.later.length) this.later.shift()!();
  }

  enter() {
    this.active = true;
    sessionStorage.setItem(MODE, 'on');
    document.documentElement.toggleAttribute('data-editing', true);
    requestAnimationFrame(() => this.fit());
  }

  /** Stops editing the page. What changed waits in the dev server. */
  leave() {
    if (this.editing) this.stop();
    this.active = false;
    this.message = '';
    sessionStorage.removeItem(MODE);
    document.documentElement.toggleAttribute('data-editing', false);
    requestAnimationFrame(() => this.fit());
  }

  /** Puts the popover above what is selected, or below it where there is no room. */
  private float() {
    const { popover, isPicked } = this;
    const span = popover && isPicked && this.span();

    if (!span) return;

    const range = document.createRange();

    range.setStart(nodeOf(span.from.el), span.from.offset);
    range.setEnd(nodeOf(span.to.el), span.to.offset);

    const { left, top, bottom, width } = range.getBoundingClientRect();
    const { offsetWidth, offsetHeight, style } = popover;
    const isAbove = top - offsetHeight - 10 >= 8;
    const middle = left + width / 2 - offsetWidth / 2;

    style.left = `${Math.round(within(middle, offsetWidth, innerWidth))}px`;
    style.top = `${Math.round(isAbove ? top - offsetHeight - 10 : bottom + 10)}px`;
    popover.toggleAttribute('data-below', !isAbove);
  }

  /** Keeps the bar on screen as its size changes. */
  private fit() {
    const { at, bar } = this;

    if (!bar || !at) return;

    const { width, height } = bar.getBoundingClientRect();

    this.at = {
      x: within(at.x, width, innerWidth),
      y: within(at.y, height, innerHeight)
    };
  }

  private restore() {
    const { selected } = this;
    const runs = this.current();

    if (selected && !selected.block) this.stop();
    if (!selected || !runs.length) return;

    this.enable(runs);
    if (this.linking) return;

    const [anchor, focus] = [selected.anchor, selected.focus].map((x) =>
      spotAt(runs, x)
    ) as [Spot, Spot];
    const [from, to] = [nodeOf(anchor.el), nodeOf(focus.el)];
    const now = getSelection()!;

    this.float();
    if (document.activeElement != this.host)
      this.host!.focus({ preventScroll: true });

    if (
      now.anchorNode != from ||
      now.anchorOffset != anchor.offset ||
      now.focusNode != to ||
      now.focusOffset != focus.offset
    )
      now.setBaseAndExtent(from, anchor.offset, to, focus.offset);
  }

  private select(anchor: Place, focus = anchor) {
    this.selected = { ...this.selected!, anchor, focus };
    this.restore();
  }

  private enable(runs: HTMLElement[]) {
    const host = hostOf(runs);
    const set = (el: HTMLElement, value: string) => {
      if (el.getAttribute('contenteditable') != value)
        el.setAttribute('contenteditable', value);
    };

    if (host != this.host) this.release();
    this.host = host;
    set(host, 'plaintext-only');
    for (const el of lockedIn(host, runs)) set(el, 'false');
  }

  private release() {
    const { host } = this;
    const inside = host?.querySelectorAll('[contenteditable]') ?? [];

    host?.removeAttribute('contenteditable');
    for (const el of inside) el.removeAttribute('contenteditable');
    this.host = undefined;
  }

  private start(el: HTMLElement, { clientX, clientY }: MouseEvent) {
    const block = this.server.latest(idOf(el).block, 'blocks');

    if (!block) return;

    this.selected = { block, anchor: { offset: 0 }, focus: { offset: 0 } };

    const runs = this.current();
    const host = hostOf(runs);
    const now = getSelection()!;
    const caret = document.caretRangeFromPoint(clientX, clientY);
    const placeAt = (node: Node, offset: number, forward = false) =>
      placeOf(runs, spotOf(runs, node, offset, forward));
    const isDragged =
      !now.isCollapsed &&
      host.contains(now.anchorNode) &&
      host.contains(now.focusNode);

    const anchor = isDragged
      ? placeAt(now.anchorNode!, now.anchorOffset, true)
      : caret && host.contains(caret.startContainer)
        ? placeAt(caret.startContainer, caret.startOffset)
        : placeOf(runs, { el, offset: el.textContent!.length });
    const focus = isDragged ? placeAt(now.focusNode!, now.focusOffset) : anchor;

    this.enter();
    this.editing = true;
    this.select(anchor, focus);
    this.track();
  }

  /** Leaves the text, but stays in the mode. */
  stop() {
    void this.flush();
    void this.queue(async () => {
      const isBlank = (el: HTMLElement) => textOf(el) == BLANK;

      if (all().some(isBlank) && !this.current().some(isBlank))
        await this.server.ask({ do: 'tidy' });

      if (this.editing) return;

      for (const el of all()) {
        const draft = this.drafts.get(this.runOf(el));
        if (draft?.held) nodeOf(el).data = draft.was;
      }

      this.dropHeld();
    });
    this.release();
    this.selected = undefined;
    this.editing = this.linking = this.isPicked = this.pressing = false;
    this.marks = [];
    getSelection()!.removeAllRanges();
  }

  private dropHeld() {
    for (const [id, { held }] of [...this.drafts])
      if (held) this.drafts.delete(id);
  }

  private refusal() {
    return [...this.drafts.values()].find((x) => x.error)?.error;
  }

  /** Follows the selection, for the popover and to put it back. */
  private track() {
    const { anchorNode, anchorOffset, focusNode, focusOffset } =
      getSelection()!;
    const runs = this.current();

    if (
      this.busy ||
      !runs.length ||
      !this.isInside(anchorNode) ||
      !this.isInside(focusNode)
    )
      return;

    const forward = !!(
      anchorNode!.compareDocumentPosition(focusNode!) &
      Node.DOCUMENT_POSITION_FOLLOWING
    );

    this.selected = {
      block: this.selected!.block,
      anchor: placeOf(runs, spotOf(runs, anchorNode!, anchorOffset, forward)),
      focus: placeOf(runs, spotOf(runs, focusNode!, focusOffset, !forward))
    };

    const { from, to } = this.span()!;
    const picked = runs
      .slice(runs.indexOf(from.el), runs.indexOf(to.el) + 1)
      .filter((el) => el.textContent!.trim());
    const marks = (picked.length ? picked : [from.el]).map((el) =>
      (el.dataset.marks ?? '').split(' ').filter(Boolean)
    );
    const { anchor, focus } = this.selected;

    this.marks = marks[0]!.filter((x) => marks.every((y) => y.includes(x)));
    this.isPicked = anchor.offset != focus.offset || this.marks.includes('a');
    this.float();
  }

  /** The selection in order, without empty ends of runs beside it. */
  private span(): { from: Spot; to: Spot } | undefined {
    const { selected } = this;
    const runs = this.current();

    if (!selected || !runs.length) return;

    const { anchor, focus } = selected;

    if (anchor.offset == focus.offset) {
      const at = spotAt(runs, focus);
      return { from: at, to: at };
    }

    const [from, to] = [anchor.offset, focus.offset].sort((a, b) => a - b);

    return {
      from: spotAt(runs, { offset: from!, after: true }),
      to: spotAt(runs, { offset: to! })
    };
  }

  private click(event: MouseEvent) {
    const target = event.target as Element;

    if (target.closest('[data-editor]')) return;

    const { active } = this;
    const wanted = isMac ? event.metaKey : event.ctrlKey;
    const isFollowed = wanted && target.closest('a[href]:not([href^="#"])');

    if (active && (isFollowed || target.closest(CONTROLS))) return;

    const el =
      target.closest<HTMLElement>(TAG) ??
      (target.closest(PROSE) && target.querySelector<HTMLElement>(TAG));
    const isInside = this.isInside(target);

    if (isInside || (el && (wanted || active))) {
      event.preventDefault();
      event.stopPropagation();
    }

    if (isInside) return;
    if (this.editing) this.stop();
    if (el && (wanted || active)) this.start(el, event);
  }

  private press(event: KeyboardEvent) {
    if (event.isComposing) return;

    const isHandled = this.isInside(event.target)
      ? this.pressInside(event)
      : this.pressOutside(event);

    if (isHandled) event.preventDefault();
    if (isHandled || this.isInside(event.target)) event.stopPropagation();
  }

  /** Whether a shortcut that works wherever the focus is was used. */
  private shortcut({ metaKey, ctrlKey, shiftKey, key }: KeyboardEvent) {
    if (!(isMac ? metaKey : ctrlKey)) return false;

    if (key.toLowerCase() == 's') this.save();
    else if (key.toLowerCase() == 'z') this.undo(shiftKey ? 1 : -1);
    else return false;

    return true;
  }

  private pressOutside(event: KeyboardEvent) {
    if ((event.target as Element).closest?.(FIELDS)) return false;

    const hasDialog = document.querySelector('dialog[open], [role=dialog]');

    if (event.key == 'Escape' && this.active && !hasDialog) {
      this.leave();
      return true;
    }

    return this.files.some((x) => x.count > 1) && this.shortcut(event);
  }

  private pressInside(event: KeyboardEvent) {
    const { key, shiftKey } = event;
    const command = isMac ? event.metaKey : event.ctrlKey;
    const tool = TOOLS.find(
      (x) => x.key == key.toUpperCase() && !!x.shift == shiftKey
    );
    const isArrow = key == 'ArrowLeft' || key == 'ArrowRight';

    if (command && tool) this.use(tool.tag);
    else if (key == 'Escape' || (key == 'Enter' && command)) this.stop();
    else if (key == 'Enter') shiftKey || this.split();
    else if (this.busy && isArrow)
      this.later.push(() => this.collapse(key == 'ArrowLeft'));
    else return this.shortcut(event);

    return true;
  }

  private collapse(toStart: boolean) {
    const span = this.span();

    if (span)
      this.select({
        ...placeOf(this.current(), toStart ? span.from : span.to),
        after: toStart
      });
  }

  private input(event: InputEvent) {
    const { inputType, data, isComposing } = event;

    if (
      !this.isInside(event.target) ||
      isComposing ||
      inputType == 'insertCompositionText'
    )
      return;

    event.preventDefault();

    if (inputType == 'insertText') this.put(data!);
    else if (inputType == 'insertReplacementText')
      this.put(
        data ?? event.dataTransfer!.getData('text/plain'),
        event.getTargetRanges()[0]
      );
    else if (inputType == 'insertParagraph') this.split();
    else if (inputType.startsWith('delete')) this.erase(inputType);
  }

  private erase(type: string) {
    if (this.busy) return void this.later.push(() => this.erase(type));

    this.track();

    const selection = getSelection()!;
    const isForward = type.endsWith('Forward');

    if (selection.isCollapsed) {
      const text = this.current().map(textOf).join('');
      const edge = isForward ? text.length : 0;

      if (text == BLANK || this.selected!.focus.offset == edge)
        return this.join(isForward);

      selection.modify(
        'extend',
        isForward ? 'forward' : 'backward',
        /Word/.test(type)
          ? 'word'
          : /Line/.test(type)
            ? 'lineboundary'
            : 'character'
      );
    }

    this.put('');
  }

  private paste(event: ClipboardEvent) {
    if (!this.isInside(event.target)) return;

    event.preventDefault();
    event
      .clipboardData!.getData('text/plain')
      .replace(/\r/g, '')
      .split(/\n\s*\n/)
      .forEach((text, i) => {
        if (i) this.split();
        this.put(text.replace(/\s*\n\s*/g, ' '));
      });
  }

  /** Takes what an input method wrote into the page itself. */
  private composed({ target }: Event) {
    if (this.composing || !this.isInside(target)) return;

    const { focusNode, focusOffset } = getSelection()!;
    const { el, offset } = spotOf(
      this.current(),
      focusNode!,
      focusOffset,
      false
    );

    this.type(el, textOf(el), offset);
  }

  /** Replaces the selection, or a range, with text. */
  private put(text: string, range?: StaticRange) {
    if (this.busy) return void this.later.push(() => this.put(text));

    this.track();

    const runs = this.current();
    const span = range
      ? {
          from: spotOf(runs, range.startContainer, range.startOffset, true),
          to: spotOf(runs, range.endContainer, range.endOffset, false)
        }
      : this.span();

    if (!span) return;

    const { from, to } = span;

    if (from.el == to.el) {
      if (from.offset >= to.offset && !text) return;

      const now = textOf(from.el);

      if (now == BLANK) {
        if (text.trim()) this.type(from.el, text, text.length);
        return;
      }

      const next = now.slice(0, from.offset) + text + now.slice(to.offset);

      if (next.trim())
        return this.type(from.el, next, from.offset + text.length);
    }

    const point = ({ el, offset }: Spot): Point => ({
      run: runs.indexOf(el),
      offset
    });
    const [start, end] = [point(from), point(to)];

    this.change(
      (now) => {
        const at = ({ run, offset }: Point) => ({
          run: idOf(now[run]!).run,
          offset
        });
        return { type: 'replace', from: at(start), to: at(end), text };
      },
      { offset: placeOf(runs, from).offset + text.length }
    );
  }

  private type(el: HTMLElement, text: string, offset: number) {
    const id = this.runOf(el);
    const hidden = /[\u200b\u2060]/g;
    const typed = text.replace(hidden, '');

    if (!typed) return;

    offset -= text.slice(0, offset).match(hidden)?.length ?? 0;

    const { was = textOf(el), sent } = this.drafts.get(id) ?? {};
    const shown = visible(typed);
    const node = nodeOf(el);

    this.drafts.set(id, { text: typed, was, sent });
    if (node.data != shown) node.data = shown;
    this.select({ ...placeOf(this.current(), { el, offset }), after: false });
    this.track();
    this.message = '';
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), PAUSE);
  }

  /** Sends what was typed to the server. */
  flush() {
    clearTimeout(this.timer);

    if (this.composing) return this.work;

    return this.queue(async () => {
      for (const id of [...this.drafts.keys()]) await this.send(id);
    });
  }

  private async send(id: string) {
    let text = '';

    for (let tries = 0; tries < 5; tries++) {
      const now = this.runNow(id);
      const draft = this.drafts.get(now);

      if (!draft && text) this.lose(text);
      if (!draft || draft.held) return;

      const [page, run] = now.split(':') as [string, string];

      text = draft.text;

      const el = all().find((x) => this.runOf(x) == now);
      const runs = el
        ? all().filter((x) => idOf(x).block == idOf(el).block)
        : [];

      draft.sent = {
        text,
        block: el ? idOf(el).block : '',
        start: el ? placeOf(runs, { el, offset: 0 }).offset : 0
      };

      const { error } = await this.server.ask({
        do: 'apply',
        page,
        op: { type: 'text', run: Number(run), text }
      });

      if (error != 'stale') return this.settled(id, text, error);
    }
  }

  private settled(id: string, text: string, error?: string) {
    const now = this.runNow(id);
    const draft = this.drafts.get(now);

    if (draft) {
      const { was, text: typed } = draft;
      const has = error ? was : text.trim();

      if (typed != text)
        this.drafts.set(now, { ...draft, was: has, sent: undefined });
      else if (error || text != has)
        this.drafts.set(now, { text, was: has, held: true, error });
      else this.drafts.delete(now);
    }

    this.message = error ?? this.refusal() ?? (draft ? '' : this.message);
  }

  private queue(run: () => Promise<unknown>) {
    return (this.work = this.work
      .then(run)
      .catch((error) => (this.message = String(error))));
  }

  /** Makes a change that redraws the text, holding back typing until it has. */
  private change(op: (runs: HTMLElement[]) => Op, caret?: Place) {
    this.redraw(async () => {
      const page = this.selected?.block.split(':')[0];

      if (!page) return;
      await this.rendered(page);

      const runs = this.current();

      if (!runs.length) return;

      const asked = op(runs);

      if (asked.type == 'split' || asked.type == 'join') {
        const refused = this.refusal();

        if (refused) return refused;
        this.dropHeld();
      }

      const reply = await this.server.ask({ do: 'apply', page, op: asked });
      const { error, page: next, caret: moved } = reply;

      if (error) return error;

      if (this.selected && (moved || caret)) {
        const place = moved
          ? { offset: moved.offset, after: !moved.offset }
          : caret!;

        this.selected = {
          block: moved ? `${next}:${moved.block}` : this.selected.block,
          anchor: place,
          focus: place
        };
      }

      await this.rendered(next!);
    });
  }

  /** Runs what will redraw the text after typing is sent, and says why if it is refused. */
  private redraw(run: () => Promise<string | undefined | void>) {
    this.busy++;
    void this.flush();
    void this.queue(async () => {
      try {
        this.message = say(await run());
      } finally {
        this.resume();
      }
    });
  }

  private split() {
    if (this.busy) return void this.later.push(() => this.split());

    this.track();
    this.change(() => {
      const { from, to } = this.span()!;
      const point = ({ el, offset }: Spot) => {
        const { text = '' } = this.drafts.get(this.runOf(el)) ?? {};
        const lead = text.length - text.trimStart().length;

        return { run: idOf(el).run, offset: Math.max(0, offset - lead) };
      };

      return { type: 'split', from: point(from), to: point(to) };
    });
  }

  /** Joins this paragraph to the one before, or the next one to it. */
  private join(isNext: boolean) {
    const target = (block: string) =>
      Number(block.split(':')[1]) + (isNext ? 1 : 0);
    const at = target(this.selected!.block);

    if (at && all().some((el) => idOf(el).block.endsWith(`:${at}`)))
      this.change((runs) => ({
        type: 'join',
        block: target(idOf(runs[0]!).block)
      }));
  }

  use(tag: Tag) {
    if (!this.editing) return;

    this.track();

    if (tag == 'a' && !this.marks.includes('a')) {
      this.pick();
      this.linking = true;
    } else this.format(tag);
  }

  /** Leaves the text as it is, rather than linking it. */
  unlink() {
    this.linking = false;
    this.restore();
  }

  format(tag: Tag, href?: string) {
    this.linking = false;
    this.pick();
    this.change(() => {
      const { from, to } = this.span()!;
      const point = ({ el, offset }: Spot) => ({ run: idOf(el).run, offset });

      return { type: 'format', from: point(from), to: point(to), tag, href };
    });
  }

  /** With only a caret, selects the word it is in. */
  private pick() {
    const { anchor, focus } = this.selected!;

    if (anchor.offset != focus.offset) return;

    const text = this.current().map(textOf).join('');
    const isWord = (at: number) => /[\p{L}\p{N}_'’-]/u.test(text[at] ?? '');
    let from = focus.offset;
    let to = focus.offset;

    while (isWord(from - 1)) from--;
    while (isWord(to)) to++;

    if (from == to) return;

    this.isPicked = true;
    this.select({ offset: from, after: true }, { offset: to });
  }

  /** The file of the text being edited, or else of the first there is. */
  shownFile() {
    const page =
      this.selected?.block.split(':')[0] ?? this.pages.split(',')[0]!;
    const id = this.server.latestPage(page);

    return this.files.find((x) => x.page == id);
  }

  undo(step: number) {
    this.redraw(async () => {
      const file = this.shownFile();
      const to = file ? file.at + step : -1;

      if (!file || to < 0 || to >= file.count) return;

      const { page } = file;
      const reply = await this.server.ask({ do: 'travel', page, to });

      if (reply.error) return reply.error;
      await this.rendered(reply.page!);
    });
  }

  save() {
    void this.flush();
    void this.queue(async () => {
      const { error } = await this.server.ask({ do: 'save' });
      this.message = error ?? this.refusal() ?? '';
    });
  }

  /** Goes back to what is on disk, which can be undone. */
  discard() {
    this.redraw(async () => {
      const file = this.shownFile();

      if (!file) return;

      const { page } = file;
      const reply = await this.server.ask({ do: 'discard', page });

      if (reply.error) return reply.error;
      await this.rendered(reply.page!);
    });
  }

  /** Drags the bar by any part that isn't a control. */
  private grab(event: PointerEvent) {
    const bar = event.currentTarget as HTMLElement;

    if ((event.target as Element).closest('button')) return;

    const { left, top, width, height } = bar.getBoundingClientRect();
    const [dx, dy] = [event.clientX - left, event.clientY - top];
    const move = ({ clientX, clientY }: PointerEvent) => {
      this.at = {
        x: within(clientX - dx, width, innerWidth),
        y: within(clientY - dy, height, innerHeight)
      };
    };
    const drop = () => {
      bar.removeEventListener('pointermove', move);
      if (this.at) localStorage.setItem(PLACE, JSON.stringify(this.at));
    };

    event.preventDefault();
    bar.setPointerCapture(event.pointerId);
    bar.addEventListener('pointermove', move);
    bar.addEventListener('lostpointercapture', drop, { once: true });
  }

  render() {
    const { active, at, hasProse, files, message, is: self } = this;
    const isDirty = files.some((x) => x.at != x.saved);

    if (!hasProse && !active && !isDirty) return null;

    return (
      <div data-editor>
        <Popover />
        <div
          data-bar
          role="toolbar"
          aria-label="Edit page"
          ref={(el: HTMLElement | null) => {
            self.bar = el ?? undefined;
          }}
          style={
            at
              ? {
                  left: `${at.x}px`,
                  top: `${at.y}px`,
                  bottom: 'auto',
                  translate: 'none'
                }
              : {}
          }
          onPointerDown={(event: any) => self.grab(event)}
          onMouseDown={(event: any) => event.preventDefault()}>
          {message ? <p role="status">{message}</p> : null}
          {active ? <Tools /> : <Enter />}
        </div>
      </div>
    );
  }
}

function recall() {
  try {
    const at = JSON.parse(localStorage.getItem(PLACE)!);

    if (at.x < innerWidth - 40 && at.y < innerHeight - 40) return at;
  } catch {}
}
