import { Component } from '@expressive/mvc';

import { BLANK } from './blank';
import { Connection, type Hot } from './connection';
import { changesIn, DIFF, Highlighter, selectionIn } from './highlight';
import type { Op, Point, Tag } from './markdown';
import type { Kind } from './insert';
import { blocksFor, Menu, Plus } from './menu';
import {
  all,
  BLOCK,
  difference,
  hostOf,
  idOf,
  lockedIn,
  nodeOf,
  placeOf,
  pointAt,
  show,
  spotAt,
  spotOf,
  TAG,
  takeBack,
  textOf,
  topOf,
  type Place,
  type Spot
} from './page';
import type { Ask, Compared, Moved, Status, Stop } from './protocol';
import { Changes, Enter, isMac, Popover, Tools, TOOLS } from './views';

const PLACE = 'expressive-edit:bar';
const MODE = 'expressive-edit:mode';
const CONTROLS =
  'button, summary, input, select, textarea, label, video, audio, [role=button], [role=tab]';
const FIELDS = 'input, textarea, select, [contenteditable]';
const MODIFIERS = /^(Shift|Control|Alt|Meta)$/;
const PAUSE = 250;

const say = (error: string | void) =>
  error == 'stale' ? 'The page changed meanwhile - try again.' : (error ?? '');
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

/** The handles of the timeline: the version shown, and with a diff what it is compared with. */
export type End = 'from' | 'to';

interface Selected {
  block: string;
  anchor: Place;
  focus: Place;
}

/** Where a block is to be added, and what the menu for it is beside. */
interface Adding {
  page: string;
  /** Unless it goes at the end of the page. */
  block?: string;
  /** What the menu is beside, unless it is the text being edited. */
  beside?: HTMLElement;
  /** What has been typed to find one. */
  query: string;
  /** Code was chosen, and is to be typed in the menu. */
  isCode?: boolean;
}

/** An input method writing into the page, and the text as it was before. */
interface Composing {
  runs: [string, string][];
  /** Where it began, unless the text is being redrawn. */
  selected?: Selected;
  /** Settled once it ends, for hot updates to wait: redrawing the text would cancel it. */
  ended: Promise<void>;
  end(): void;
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
  /** The dev server won't let this browser edit. */
  denied = false;
  message = '';
  at?: { x: number; y: number } = recall();
  /** What the page shows two versions of. */
  compared?: Compared = undefined;
  /** The stops the timeline is on its way to. */
  goal?: { file: string; from?: string; to?: string } = undefined;
  /** Its handle that is held. */
  scrubbing?: { file: string; end: End } = undefined;

  adding?: Adding = undefined;

  private server!: Connection;
  private selected?: Selected;
  private host?: HTMLElement;
  bar?: HTMLElement;
  popover?: HTMLElement;
  plus?: HTMLElement;
  menu?: HTMLElement;
  /** What was typed while a block is being added and nothing has the caret, for the block alone. */
  private typed?: (() => void)[];
  /** The block last pointed at or edited. */
  private near = '';
  private drafts = new Map<string, Draft>();
  private work: Promise<unknown> = Promise.resolve();
  /** Changes that will redraw the text. What is done meanwhile is for `later`. */
  private busy = 0;
  private later: (() => void)[] = [];
  /** What the mouse has chosen so far. */
  private choosing?: { anchor: Place; focus: Place };
  /** Of the changes under way, how many are done but for the mouse still choosing text. */
  private held = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private waiting = new Set<() => void>();
  private pages = '';
  private composing?: Composing;
  private path = '';
  private highlighter = new Highlighter(() => this.highlights());

  protected new() {
    const events = new AbortController();
    const { signal } = events;
    const { draw } = this.highlighter;
    const on = (type: string, handler: (event: any) => void) =>
      document.addEventListener(type, handler, { capture: true, signal });

    on('click', (event) => this.click(event));
    on('keydown', (event) => this.press(event));
    on('beforeinput', (event) => this.input(event));
    on('input', (event) => this.written(event));
    on('compositionstart', ({ target }) => {
      if (this.isInside(target)) this.compose();
    });
    on('compositionend', ({ data }) => this.composed(data));
    on('focusin', ({ target }) => {
      const isOurs = target.closest?.('[data-mdx-editor]');
      if (this.editing && !isOurs && !this.isInside(target)) this.stop();
    });
    on('paste', (event) => this.paste(event));
    on('dragstart', (event) => {
      if (this.isInside(event.target)) event.preventDefault();
    });
    on('selectionchange', () => {
      this.track();
      draw();
    });
    on('pointerdown', ({ target }) => {
      this.release();
      this.pressing = this.isInside(target);
      this.choosing = undefined;
    });
    on('pointerover', ({ target }) => {
      const el = this.textAt(target);
      if (el && !this.adding) this.point(idOf(el).block);
    });
    for (const type of ['pointerup', 'pointercancel', 'contextmenu'])
      on(type, () => this.release());
    on('scroll', (event) => {
      this.float();
      this.place();
      this.highlighter.scroll(event);
    });
    const { navigation } = window as { navigation?: EventTarget };

    navigation?.addEventListener('currententrychange', () => this.checkPath(), {
      signal
    });
    on('transitionend', draw);
    on('load', draw);
    addEventListener(
      'focus',
      () => {
        const { compared } = this;
        if (compared)
          void this.server.ask({ do: 'compare', file: compared.file });
      },
      { signal }
    );
    addEventListener('resize', () => (this.float(), this.fit(), this.place()), {
      signal
    });
    addEventListener('pagehide', () => void this.flush(), { signal });

    this.server = new Connection(this.hot);

    const unlisten = this.server.listen({
      moved: (data) => this.moved(data),
      status: (status) => {
        const others = this.files.filter((x) => x.file != status.file);
        this.files = [...others, status];
      },
      compared: (data) => {
        const isHere = !!data && this.isHere(data);

        if (isHere && !this.compared) this.stop();
        this.compared = isHere ? data : undefined;
      },
      lost: () => {
        this.message = "The dev server is gone - what is typed now isn't kept.";
      },
      update: () => this.composing?.ended
    });
    const observer = new MutationObserver((records) => {
      const isOurs = ({ target }: MutationRecord) =>
        target instanceof Element &&
        target.closest('[data-mdx-editor], [data-mdx-highlights]');

      if (records.every(isOurs)) return;
      this.settle();
      draw();
    });
    const resized = new ResizeObserver(() => {
      this.place();
      draw();
    });

    resized.observe(document.body);
    void document.fonts.ready.then(draw);

    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['data-edit']
    });

    this.get(({ isPicked, linking }) => {
      if (isPicked || linking) requestAnimationFrame(() => this.float());
      draw();
    });
    this.get(({ compared }) => {
      if (compared) this.path ||= location.pathname;
      else this.path = '';

      requestAnimationFrame(() => this.fit());
    });

    if (sessionStorage.getItem(MODE)) this.enter();
    this.settle();

    return () => {
      events.abort();
      observer.disconnect();
      resized.disconnect();
      this.highlighter.remove();
      unlisten();
      this.composing?.end();
      this.disable();
      clearTimeout(this.timer);
      document.documentElement.removeAttribute('data-mdx-editing');
    };
  }

  private moved(data: Moved) {
    if (this.selected) {
      const { block } = this.selected;
      const [page, index] = block.split(':');

      this.selected.block = this.server.latest(block, 'blocks');
      if (page == data.from && data.lost.includes(Number(index)))
        this.selected.focus = this.selected.anchor;
    }

    for (const [id, draft] of [...this.drafts]) {
      const now = this.runNow(id);

      if (now == id) continue;

      this.drafts.delete(id);

      if (now) this.drafts.set(now, draft);
      else if (draft.sent) this.respell(draft, data.to);
      else if (draft.text.trim() != draft.was.trim()) this.lose(draft.text);
    }

    if (this.current().some((el) => !this.runOf(el))) void this.hold(data.to);
    for (const check of [...this.waiting]) check();
  }

  /** Holds back what is done until the page has other runs. */
  private async hold(page: string, then?: () => void) {
    this.busy++;

    try {
      await this.rendered(page);
      then?.();
    } finally {
      this.resume();
    }
  }

  private lose(text: string) {
    this.message = `This text changed in the file, so “${text.slice(0, 60)}” was left out.`;
  }

  /** Puts what was typed since back where the text was divided into other runs, as by an address in it becoming a link. */
  private respell({ text, sent }: Draft, page: string) {
    const { block, start } = sent!;
    const trim = (x: string) => (start ? x : x.trimStart());
    const was = trim(sent!.text).trimEnd();
    const next = trim(text);

    if (next == was) return;

    const { head, tail } = difference(was, next);
    const typed = next.slice(head, next.length - tail);

    void this.hold(page, () => {
      const runs = this.runsOf(this.server.latest(block, 'blocks'));
      const now = runs.map(textOf).join('');

      if (runs.length && now.startsWith(was, start)) {
        const { el, offset } = spotAt(runs, {
          offset: start + head,
          after: true
        });
        const end = offset + was.length - tail - head;
        const old = textOf(el);

        if (end <= old.length)
          return this.write(el, old.slice(0, offset) + typed + old.slice(end));
      }

      this.lose(typed || text);
    });
  }

  private runNow(id: string) {
    return this.server.latest(id, 'runs');
  }

  private runOf(el: HTMLElement) {
    const { page, run } = idOf(el);
    return this.runNow(`${page}:${run}`);
  }

  private current() {
    return this.runsOf(this.selected?.block);
  }

  /** A block's runs, by what the page calls them. */
  private runsOf(block = '') {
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

  /** Closes the diff once its page is left, which a router may say only after it shows the next. */
  private checkPath() {
    if (!this.path || this.path == location.pathname) return;

    this.path = '';
    void this.server.ask({ do: 'close' });
  }

  /** Puts typing, the caret and what is editable back after the page renders. */
  private settle() {
    if (this.composing) return;

    const pages = [...new Set(all().map((el) => idOf(el).page))];

    this.hasProse = pages.length > 0;

    if (pages.join() != this.pages) {
      this.pages = pages.join();
      void this.server.ask({ do: 'hello', pages }).then(({ error }) => {
        this.denied = !!error;
      });
    }

    if (this.path) setTimeout(() => this.checkPath(), PAUSE);

    if (this.drafts.size)
      for (const el of all()) {
        const draft = this.drafts.get(this.runOf(el));

        if (draft) show(el, draft.text);
      }

    const { adding } = this;
    const isHere = (x: string) =>
      this.server.latestPage(x) == this.server.latestPage(adding!.page);

    if (adding && !pages.some(isHere)) this.adding = undefined;
    if (this.selected) this.restore();
    this.place();
    for (const check of [...this.waiting]) check();
  }

  private rendered(page: string) {
    return new Promise<void>((done) => {
      const check = () => {
        const now = this.server.latestPage(page);
        if (all().some((el) => idOf(el).page == now)) finish();
      };
      const finish = () => {
        clearTimeout(timer);
        this.waiting.delete(check);
        done();
      };
      const expire = () => {
        if (this.composing) void this.composing.ended.then(wait);
        else finish();
      };
      const wait = () => {
        timer = setTimeout(expire, 3000);
      };
      let timer: ReturnType<typeof setTimeout> | undefined;

      wait();

      this.waiting.add(check);
      check();
    });
  }

  /** The mouse is let go: what it chose while the text was redrawn goes after what was done before. */
  private release() {
    const { held } = this;

    this.pressing = false;
    this.held = 0;

    if (!held) return;

    const runs = this.current();
    const places = this.chosen(runs);

    if (places) {
      const placed = this.placedIn(runs);
      this.later.push(() =>
        this.select(placed(places.anchor), placed(places.focus))
      );
    }

    for (let i = 0; i < held; i++) this.resume();
  }

  private resume() {
    if (this.pressing) return void this.held++;

    this.busy--;
    this.restore();
    this.track();

    while (!this.busy && this.later.length)
      try {
        this.later.shift()!();
      } catch (error) {
        this.message = String(error);
      }
  }

  /** Does something now, or in its turn once the text is redrawn. */
  private act(run: () => void) {
    if (this.busy) this.later.push(run);
    else run();
  }

  enter() {
    this.active = true;
    sessionStorage.setItem(MODE, 'on');
    document.documentElement.toggleAttribute('data-mdx-editing', true);
    requestAnimationFrame(() => this.fit());
  }

  leave() {
    this.stop();
    if (this.compared) this.diff();
    this.active = false;
    this.message = '';
    sessionStorage.removeItem(MODE);
    document.documentElement.toggleAttribute('data-mdx-editing', false);
    requestAnimationFrame(() => this.fit());
  }

  private rangeOf() {
    const span = this.span();

    if (!span) return;

    const range = document.createRange();

    range.setStart(nodeOf(span.from.el), span.from.offset);
    range.setEnd(nodeOf(span.to.el), span.to.offset);

    return range;
  }

  /** Puts the popover above what is selected, or below it where there is no room. */
  private float() {
    const { popover, isPicked } = this;
    const range = popover && isPicked && this.rangeOf();

    if (!range) return;

    const { left, top, bottom, width } = range.getBoundingClientRect();
    const { offsetWidth, offsetHeight, style } = popover;
    const isAbove = top - offsetHeight - 10 >= 8;
    const middle = left + width / 2 - offsetWidth / 2;

    style.left = `${Math.round(within(middle, offsetWidth, innerWidth))}px`;
    style.top = `${Math.round(isAbove ? top - offsetHeight - 10 : bottom + 10)}px`;
    popover.toggleAttribute('data-below', !isAbove);
  }

  /** Puts the + beside the first line of a block, left of the list, table or note it is in. */
  point(block = this.near) {
    const { plus } = this;

    this.near = this.server.latest(block, 'blocks');

    const runs = this.runsOf(this.near);

    plus?.toggleAttribute('data-open', !!runs.length);
    if (!plus || !runs.length) return;

    let outer = hostOf(runs);

    for (let next: HTMLElement | null | undefined = outer; next;) {
      outer = next;
      next = next.parentElement?.closest<HTMLElement>(
        'ul, ol, table, blockquote, [role=note]'
      );
    }

    const { top } = runs[0]!.getBoundingClientRect();
    const size = parseFloat(getComputedStyle(runs[0]!).fontSize);
    const left = outer.getBoundingClientRect().left - 38;

    plus.style.left = `${Math.round(Math.max(4, left))}px`;
    plus.style.top = `${Math.round(top + size * 0.6 - 13)}px`;
  }

  /** Puts the + beside its block, and the menu under what it is opened from, or above it where there is more room. */
  place() {
    const { adding, menu } = this;

    this.point();
    const beside = adding?.beside ?? this.host;

    if (!menu || !beside) return;

    const { left, top, bottom } = beside.getBoundingClientRect();
    const { offsetWidth, offsetHeight, style } = menu;
    const room = innerHeight - bottom;
    const isAbove = room < offsetHeight + 16 && top > room;

    style.left = `${Math.round(within(left, offsetWidth, innerWidth))}px`;
    style.top = isAbove ? 'auto' : `${Math.round(bottom + 8)}px`;
    style.bottom = isAbove ? `${Math.round(innerHeight - top + 8)}px` : 'auto';
  }

  /** Opens the menu of blocks to add one after the text being edited, or at the end of the page. */
  add(beside?: HTMLElement) {
    if (this.adding) return this.cancel();

    this.adding = {
      page: this.shownFile()!.page,
      block: this.selected?.block,
      beside,
      query: ''
    };
  }

  addNear() {
    if (this.adding) return this.cancel();

    const { near, plus } = this;

    this.adding = {
      page: near.split(':')[0]!,
      block: near,
      beside: plus,
      query: ''
    };
  }

  /** The menu a slash opened, which has what is typed after it even before it has the focus. */
  private slashed() {
    return this.adding?.beside ? undefined : this.adding;
  }

  find(query: string) {
    this.adding = { ...this.adding!, query };
  }

  choose(kind: Kind) {
    if (kind != 'code') return this.insert({ kind });

    this.adding = { ...this.adding!, isCode: true };
    requestAnimationFrame(() => this.place());
  }

  /** Closes the menu, and types the slash that opened it if it was meant as one. */
  cancel(text = '') {
    const { beside } = this.adding!;

    this.adding = undefined;
    if (!this.selected) return beside?.focus();

    this.host?.focus({ preventScroll: true });
    this.restore();
    if (text && !beside) this.put(text);
  }

  /** Keeps a key pressed before there is a caret for it. */
  private keep({ key, ctrlKey, metaKey }: KeyboardEvent) {
    if (!this.typed || ctrlKey || metaKey) return false;

    const run =
      key == 'Enter'
        ? () => this.split()
        : key == 'Backspace'
          ? () => this.erase('deleteContentBackward')
          : key.length == 1
            ? () => this.put(key)
            : undefined;

    if (!run) return false;

    this.typed.push(run);
    this.later.push(run);

    return true;
  }

  insert(what: Omit<Extract<Op, { type: 'insert' }>, 'type' | 'after'>) {
    const { block, page: from } = this.adding!;
    const typed: (() => void)[] = [];

    this.adding = undefined;
    this.typed = typed;
    this.act(() =>
      this.redraw(async () => {
        let error: string | undefined = 'stale';

        for (let tries = 0; error == 'stale' && tries < 5; tries++) {
          const now = block && this.server.latest(block, 'blocks');

          if (now == '') break;

          const reply = await this.server.ask({
            do: 'apply',
            page: this.server.latestPage(from),
            op: {
              type: 'insert',
              after: now ? Number(now.split(':')[1]) : undefined,
              ...what
            }
          });

          error = reply.error;
          if (error) continue;

          const { offset, to, block: added } = reply.caret!;

          this.selected = {
            block: this.server.latest(`${reply.page}:${added}`, 'blocks'),
            anchor: { offset, after: true },
            focus: { offset: to! }
          };
          this.editing = true;
          await this.rendered(reply.page!);
          this.restore();
          this.host?.scrollIntoView({ block: 'nearest' });
        }

        this.typed = undefined;
        if (error) this.later = this.later.filter((x) => !typed.includes(x));

        return error;
      })
    );
  }

  /** Whether a file that is compared is on this page. */
  private isHere({ file, page }: Compared) {
    const now = this.files.find((x) => x.file == file)?.page;
    const isShown = (x: string) =>
      x == page || this.server.latestPage(x) == now;

    return this.compared?.file == file || this.pages.split(',').some(isShown);
  }

  /** What to draw: the selection, also while its link's address has the focus, and what differs. */
  private highlights() {
    const selection = getSelection()!;
    const range = this.linking
      ? this.rangeOf()
      : this.active && !selection.isCollapsed
        ? selection.getRangeAt(0)
        : undefined;

    return [
      ...(this.compared ? changesIn(document) : []),
      ...(range ? selectionIn(range) : [])
    ];
  }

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
    const places = this.pressing ? this.choosing : selected;
    const runs = this.current();

    if (selected && !selected.block) this.close();
    if (!selected || !runs.length) return;

    this.enable(runs);

    const { activeElement } = document;

    if (
      this.linking ||
      !places ||
      (activeElement && !activeElement.contains(this.host!))
    )
      return;

    const [anchor, focus] = [places.anchor, places.focus].map((x) =>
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

    if (host != this.host) this.disable();
    this.host = host;
    set(host, 'plaintext-only');
    for (const el of lockedIn(host, runs)) set(el, 'false');
    for (const el of runs) textOf(el);
  }

  private disable() {
    const { host } = this;
    const inside = host?.querySelectorAll('[contenteditable]') ?? [];

    host?.removeAttribute('contenteditable');
    for (const el of inside) el.removeAttribute('contenteditable');
    this.host = undefined;
  }

  private start(el: HTMLElement, { clientX, clientY }: MouseEvent) {
    const { block } = idOf(el);
    const runs = this.runsOf(this.server.latest(block, 'blocks'));

    if (!runs.length) return;

    const host = hostOf(runs);
    const now = getSelection()!;
    const point = pointAt(clientX, clientY);
    const placeAt = (node: Node, offset: number, forward = false) =>
      placeOf(runs, spotOf(runs, node, offset, forward));
    const isDragged =
      !now.isCollapsed &&
      host.contains(now.anchorNode) &&
      host.contains(now.focusNode);

    const anchor = isDragged
      ? placeAt(now.anchorNode!, now.anchorOffset, true)
      : point && host.contains(point[0])
        ? placeAt(...point)
        : placeOf(runs, { el, offset: el.textContent!.length });
    const focus = isDragged ? placeAt(now.focusNode!, now.focusOffset) : anchor;

    this.enter();
    this.begin(block, runs, anchor, focus);
  }

  /** Puts the caret in a block, or selects in it. */
  private begin(
    block: string,
    runs: HTMLElement[],
    anchor: Place,
    focus = anchor
  ) {
    const placed = this.placedIn(runs);

    this.act(() => {
      this.selected = {
        block: this.server.latest(block, 'blocks'),
        anchor,
        focus
      };

      const runs = this.current();

      if (!runs.length) return this.close();

      this.selected.anchor = placed(anchor);
      this.selected.focus = placed(focus);

      this.editing = true;
      this.enable(runs);
      this.host!.focus({ preventScroll: true });
      this.restore();
      this.track();
    });
  }

  /** Leaves the diff for the text clicked in it, which stays where it is. */
  private startFromDiff(el: HTMLElement, { clientX, clientY }: MouseEvent) {
    const textIn = (runs: HTMLElement[]) =>
      runs.map((x) => x.textContent!.replaceAll('\u200b', '')).join('');
    const kept = () => {
      const blocks = new Map<string, HTMLElement[]>();

      for (const x of all())
        if (!x.closest('mdx-del, [data-mdx-change=del]')) {
          const { block } = idOf(x);
          blocks.set(block, [...(blocks.get(block) ?? []), x]);
        }

      return [...blocks.values()];
    };
    const before = kept();
    const nth = before.findIndex((runs) => runs.includes(el));
    const from = before[nth];
    const point = pointAt(clientX, clientY);
    const { compared } = this;
    const isShown =
      !compared || compared.to == `version ${this.shownFile()!.at}`;

    this.enter();
    if (!from || !isShown) return this.diff();

    const text = textIn(from);
    const spot = point ? spotOf(from, ...point, false) : { el, offset: 0 };
    const { offset } = placeOf(from, spot);
    const top = topOf(spot);

    this.diff(() => {
      const runs = kept()[nth];

      if (!runs || textIn(runs) != text) return;

      const now = topOf(spotAt(runs, { offset }));

      scrollBy({ top: now - top, behavior: 'instant' });
      this.begin(idOf(runs[0]!).block, runs, { offset });
    });
  }

  stop() {
    this.adding = undefined;
    if (this.composing) {
      this.host?.blur();
      this.composed('');
    }

    this.act(() => this.editing && this.close());
  }

  private close() {
    void this.flush();
    void this.queue(async () => {
      const isBlank = (el: HTMLElement) => textOf(el) == BLANK;

      if (all().some(isBlank) && !this.current().some(isBlank))
        await this.server.ask({ do: 'tidy' });

      if (this.editing) return;

      for (const el of all()) {
        const draft = this.drafts.get(this.runOf(el));
        if (draft?.held) show(el, draft.was);
      }

      this.dropHeld();
    });
    this.disable();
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

  /** Finds places in a block again after what was still to be done there has changed its text. */
  private placedIn(runs: HTMLElement[]) {
    const textIn = (x: HTMLElement[]) => x.map(textOf).join('');
    const was = textIn(runs);

    return (place: Place): Place => {
      const now = textIn(this.current());
      const isAfter = place.offset >= was.length - difference(was, now).tail;
      const by = isAfter ? now.length - was.length : 0;

      return { ...place, offset: place.offset + by };
    };
  }

  /** What the browser has selected in the block. */
  private chosen(runs: HTMLElement[]) {
    const { anchorNode, anchorOffset, focusNode, focusOffset } =
      getSelection()!;

    if (!runs.length || !this.isInside(anchorNode) || !this.isInside(focusNode))
      return;

    const forward = !!(
      anchorNode!.compareDocumentPosition(focusNode!) &
      Node.DOCUMENT_POSITION_FOLLOWING
    );

    return {
      anchor: placeOf(runs, spotOf(runs, anchorNode!, anchorOffset, forward)),
      focus: placeOf(runs, spotOf(runs, focusNode!, focusOffset, !forward))
    };
  }

  private track() {
    const runs = this.current();
    const places = this.chosen(runs);

    if (!places) return;
    if (this.pressing) this.choosing = places;
    if (this.busy) return;

    this.selected = { block: this.selected!.block, ...places };
    this.point(this.selected.block);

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

  /** The text a click or the pointer is on, or in the same block as. */
  private textAt(target: Element) {
    return (
      target.closest<HTMLElement>(TAG) ??
      (target.closest(BLOCK) && target.querySelector<HTMLElement>(TAG))
    );
  }

  private click(event: MouseEvent) {
    const target = event.target as Element;

    if (this.denied || target.closest('[data-mdx-editor]')) return;
    if (this.menu?.querySelector('textarea')?.value)
      return (event.preventDefault(), event.stopPropagation());

    const { active } = this;
    const wanted = isMac ? event.metaKey : event.ctrlKey;
    const isFollowed = wanted && target.closest('a[href]:not([href^="#"])');

    if (active && (isFollowed || target.closest(CONTROLS))) return this.stop();

    const el = this.textAt(target);
    const isInside = this.isInside(target);

    if (isInside || (el && (wanted || active))) {
      event.preventDefault();
      event.stopPropagation();
    }

    if (isInside) {
      this.adding = undefined;
      if (this.linking) this.unlink(true);
      if (el && this.busy) this.start(el, event);
      return;
    }

    this.stop();
    if (!el || !(wanted || active)) return;
    if (this.isDiff()) this.startFromDiff(el, event);
    else this.start(el, event);
  }

  private press(event: KeyboardEvent) {
    if (event.isComposing) return;
    if (!MODIFIERS.test(event.key)) this.release();
    this.composed('');

    const isHandled = this.isInside(event.target)
      ? this.pressInside(event)
      : this.pressOutside(event);

    if (isHandled) event.preventDefault();
    if (isHandled || this.isInside(event.target)) event.stopPropagation();
  }

  private shortcut({ metaKey, ctrlKey, shiftKey, key }: KeyboardEvent) {
    if (!(isMac ? metaKey : ctrlKey)) return false;

    if (key.toLowerCase() == 's') this.save();
    else if (key.toLowerCase() == 'z') this.undo(shiftKey ? 1 : -1);
    else return false;

    return true;
  }

  private pressOutside(event: KeyboardEvent) {
    if (this.keep(event)) return true;
    if ((event.target as Element).closest?.(FIELDS)) return false;

    const hasDialog = document.querySelector('dialog[open], [role=dialog]');

    if (event.key == 'Escape' && this.active && !hasDialog) {
      if (this.adding) this.cancel();
      else if (this.compared) this.diff();
      else this.leave();
      return true;
    }

    return (
      this.files.some((x) => x.versions.length > 1) && this.shortcut(event)
    );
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
    this.composed('');

    if (data == '/') this.act(() => this.slash());
    else if (inputType == 'insertText') this.put(data!);
    else if (inputType == 'insertReplacementText')
      this.put(
        data ?? event.dataTransfer!.getData('text/plain'),
        event.getTargetRanges()[0]
      );
    else if (inputType == 'insertParagraph') this.split();
    else if (inputType.startsWith('delete')) this.erase(inputType);
  }

  /** Opens the menu where nothing else is typed. */
  private slash() {
    const isBlank = this.current().map(textOf).join('') == BLANK;

    const slashed = this.slashed();

    if (slashed)
      slashed.query ? this.find(slashed.query + '/') : this.cancel('/');
    else if (isBlank) this.add();
    else this.replace('/');
  }

  private erase(type: string) {
    if (this.busy) return void this.later.push(() => this.erase(type));
    if (!this.selected) return;
    if (this.slashed()) return this.cancel();

    this.track();

    const selection = getSelection()!;
    const isForward = type.endsWith('Forward');

    if (selection.isCollapsed) {
      const text = this.current().map(textOf).join('');
      const edge = isForward ? text.length : 0;

      if (text == BLANK || this.selected.focus.offset == edge)
        return this.join(isForward);
      if (!this.isInside(selection.focusNode)) return;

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
        if (i) this.split(' ');
        this.put(text.replace(/\s*\n\s*/g, ' '));
      });
  }

  /** Takes what a browser wrote into the page itself, as from its menu of accents. */
  private written({ target }: Event) {
    if (this.composing || !this.isInside(target)) return;

    const { focusNode, focusOffset } = getSelection()!;
    const { el, offset } = spotOf(
      this.current(),
      focusNode!,
      focusOffset,
      false
    );
    const text = takeBack(el);

    if (text != textOf(el)) this.type(el, text, offset);
  }

  private compose() {
    let end!: () => void;
    const ended = new Promise<void>((done) => (end = done));

    this.track();
    this.composing = {
      ended,
      end,
      runs: this.current().map((el) => [this.runOf(el), textOf(el)]),
      selected: this.busy ? undefined : this.selected
    };
  }

  /** Types what an input method settled on, or nothing if the browser gave up on it without saying. */
  private composed(text: string) {
    const { composing } = this;

    if (!composing) return;

    const before = new Map(
      composing.runs.map(([id, x]) => [this.runNow(id), x])
    );

    this.composing = undefined;
    composing.end();

    for (const el of all()) {
      const was = before.get(this.runOf(el));
      if (was != undefined) show(el, was);
    }

    this.act(() => {
      if (composing.selected && this.selected) {
        const { anchor, focus } = composing.selected;
        this.select(anchor, focus);
      }
      if (text) this.put(text);
    });
    this.settle();
    this.schedule();
  }

  private put(text: string, range?: StaticRange) {
    const placeAt = (node: Node, offset: number, forward: boolean) => {
      const runs = this.current();
      return placeOf(runs, spotOf(runs, node, offset, forward));
    };
    const places = range && [
      placeAt(range.startContainer, range.startOffset, true),
      placeAt(range.endContainer, range.endOffset, false)
    ];

    this.act(() => {
      const slashed = this.slashed();

      if (slashed) return this.find(slashed.query + text);
      if (places) this.select(places[0]!, places[1]);
      this.replace(text);
    });
  }

  private replace(text: string) {
    this.track();

    const span = this.span();

    if (!span) return text.trim() ? this.lose(text) : undefined;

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

    const { offset } = placeOf(this.current(), from);

    this.change(() => ({ type: 'replace', ...this.points(), text }), {
      caret: { offset: offset + text.length }
    });
  }

  /** The selection, as the file has it: it can lack spaces at the ends of what was typed. */
  private points(): { from: Point; to: Point } {
    const { from, to } = this.span()!;
    const lead = (text: string) => text.length - text.trimStart().length;
    const point = ({ el, offset }: Spot) => {
      const { text, was } = this.drafts.get(this.runOf(el)) ?? {};

      if (text != undefined) {
        offset -= lead(text) - lead(was!);
        offset = Math.max(0, Math.min(offset, was!.length));
      }

      return { run: idOf(el).run, offset };
    };

    return { from: point(from), to: point(to) };
  }

  private type(el: HTMLElement, text: string, offset: number) {
    const hidden = /[\u200b\u2060]/g;
    const typed = text.replace(hidden, '');

    if (!typed) return;

    offset -= text.slice(0, offset).match(hidden)?.length ?? 0;
    this.write(el, typed);
    this.select({ ...placeOf(this.current(), { el, offset }), after: false });
    this.track();
    this.message = '';
  }

  private write(el: HTMLElement, text: string) {
    const id = this.runOf(el);
    const { was = textOf(el), sent } = this.drafts.get(id) ?? {};

    this.drafts.set(id, { text, was, sent });
    show(el, text);
    this.schedule();
  }

  private schedule() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), PAUSE);
  }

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

      const { error, text: has } = await this.server.ask({
        do: 'apply',
        page,
        op: { type: 'text', run: Number(run), text }
      });

      if (error != 'stale') return this.settled(id, text, has, error);
    }

    this.schedule();
  }

  private settled(id: string, text: string, now?: string, error?: string) {
    const run = this.runNow(id);
    const draft = this.drafts.get(run);

    if (draft) {
      const { text: typed, was } = draft;
      const has = now ?? was;

      if (typed != text)
        this.drafts.set(run, { ...draft, was: has, sent: undefined });
      else if (error || text != has)
        this.drafts.set(run, { text, was: has, held: true, error });
      else this.drafts.delete(run);
    }

    this.message = error ?? this.refusal() ?? (draft ? '' : this.message);
  }

  private queue(run: () => Promise<unknown>) {
    return (this.work = this.work
      .then(run)
      .catch((error) => (this.message = String(error))));
  }

  /** Makes a change that redraws the text, holding back what is done until it has. */
  private change(
    op: (runs: HTMLElement[]) => Op,
    { caret, orElse }: { caret?: Place; orElse?: () => void } = {}
  ) {
    this.redraw(async () => {
      let error: string | undefined = 'stale';

      for (let tries = 0; error == 'stale' && tries < 5; tries++) {
        const page = this.selected?.block.split(':')[0];

        if (!page) return;
        await this.rendered(page);

        const runs = this.current();

        if (!runs.length) return;

        const asked = op(runs);

        if (asked.type == 'split' || asked.type == 'join') {
          error = this.refusal();

          if (error) break;
          this.dropHeld();
        }

        const now = idOf(runs[0]!).page;
        const reply = await this.server.ask({
          do: 'apply',
          page: now,
          op: asked
        });

        error = reply.error;
        if (error) continue;

        const { page: next, caret: moved } = reply;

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
      }

      if (error && orElse) orElse();
      else return error;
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

  /** Starts a paragraph, or puts text here where there can't be one. */
  private split(orElse?: string) {
    this.act(() => {
      if (!this.selected) return;
      const slashed = this.slashed();

      if (slashed) {
        const [first] = blocksFor(slashed.query);
        return first && this.choose(first.kind);
      }

      this.track();
      this.change(() => ({ type: 'split', ...this.points() }), {
        orElse: orElse
          ? () => this.later.unshift(() => this.put(orElse))
          : undefined
      });
    });
  }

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
    this.act(() => {
      if (!this.editing) return;

      this.track();

      if (tag == 'a' && !this.marks.includes('a')) {
        this.pick();
        this.linking = true;
      } else this.format(tag);
    });
  }

  unlink(isMoved?: boolean) {
    this.linking = false;
    if (isMoved) this.track();
    this.host!.focus({ preventScroll: true });
    this.restore();
  }

  format(tag: Tag, href?: string) {
    this.linking = false;
    this.pick();
    this.change(() => ({ type: 'format', ...this.points(), tag, href }));
  }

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

  /** The file whose timeline is moving or compared, or of the text being edited, or else of the first there is. */
  shownFile() {
    const { compared, goal, scrubbing } = this;
    const { file } = goal ?? scrubbing ?? compared ?? {};

    if (file) return this.files.find((x) => x.file == file);

    const page =
      this.selected?.block.split(':')[0] ?? this.pages.split(',')[0]!;
    const id = this.server.latestPage(page);

    return this.files.find((x) => x.page == id);
  }

  /** What the timeline can go to: the file's versions, and with a diff its commits. */
  stops(): Stop[] {
    const { versions } = this.shownFile()!;

    return (
      this.compared?.stops ??
      versions.map((x, i) => ({ ...x, id: `version ${i}` }))
    );
  }

  /** The stop a handle is at, or on its way to. */
  indexOf(end: End) {
    const { compared, goal } = this;
    const id =
      goal?.[end] ?? compared?.[end] ?? `version ${this.shownFile()?.at}`;
    const stops = this.stops();
    const index = stops.findIndex((x) => x.id == id);

    return index < 0 ? stops.length - 1 : index;
  }

  undo(step: number) {
    if (this.compared) {
      const { at } = this.shownFile()!;
      const id = `version ${at + step}`;
      const index = this.stops().findIndex((x) => x.id == id);

      return index < 0 ? undefined : this.slide('to', index);
    }

    this.go(({ at, versions, page }) => {
      const to = at + step;
      return versions[to] ? { do: 'travel', page, to } : undefined;
    });
  }

  /** Whether the page shows a diff, which after a reload it does before that is told. */
  private isDiff() {
    return (
      !!this.compared || !!document.querySelector(`${DIFF}, [data-mdx-change]`)
    );
  }

  /** Shows what changed since the last save, or the page again. */
  diff(then?: () => void) {
    const isOpen = this.isDiff();
    const ask: Ask = isOpen
      ? { do: 'close' }
      : { do: 'compare', file: this.shownFile()!.file };

    if (!isOpen) this.stop();
    this.act(() =>
      this.redraw(async () => {
        const { error, page } = await this.server.ask(ask);

        if (page) await this.rendered(page);
        if (!error && then) this.later.unshift(then);

        return error;
      })
    );
  }

  /** Moves a handle to a stop, by way of as few others as it can however fast it is dragged. */
  slide(end: End, to: number) {
    const { file } = this.shownFile()!;
    const { goal } = this;
    const stops = this.stops();
    const { id } = stops[Math.max(0, Math.min(stops.length - 1, to))]!;

    if (id == stops[this.indexOf(end)]!.id) return;

    this.goal = { ...goal, file, [end]: id };
    if (goal) return;

    this.act(() =>
      this.redraw(async () => {
        try {
          for (let sent; sent != this.goal;) {
            sent = this.goal!;

            const ask = this.asked(sent);

            if (!ask) return;

            const { error, page } = await this.server.ask(ask);

            if (error) return error;
            if (page) await this.rendered(page);
          }
        } finally {
          this.goal = undefined;
        }
      })
    );
  }

  private asked(goal: NonNullable<Editor['goal']>): Ask | undefined {
    if (this.compared) return { do: 'compare', ...goal };

    const { page, versions } = this.shownFile()!;
    const [, to] = /^version (\d+)$/.exec(goal.to ?? '') ?? [];

    if (to)
      return {
        do: 'travel',
        page,
        to: Math.min(Number(to), versions.length - 1)
      };
  }

  /** Drags a handle of the timeline, or the version shown from anywhere on it. */
  scrub(event: PointerEvent) {
    const track = event.currentTarget as HTMLElement;
    const handle = (event.target as Element).closest<HTMLElement>(
      '[data-handle]'
    );
    const end = (handle?.dataset.handle ?? 'to') as End;
    const move = ({ clientX }: PointerEvent) => {
      const { left, width } = track.getBoundingClientRect();
      const last = this.stops().length - 1;

      this.slide(end, Math.round(((clientX - left) / width) * last));
    };
    const drop = () => {
      track.removeEventListener('pointermove', move);
      this.scrubbing = undefined;
    };

    if (event.button) return;

    event.preventDefault();
    track.setPointerCapture(event.pointerId);
    track.addEventListener('pointermove', move);
    document.addEventListener('lostpointercapture', drop, { once: true });
    this.scrubbing = { file: this.shownFile()!.file, end };
    if (!handle) move(event);
  }

  discard() {
    this.go(({ page }) => ({ do: 'discard', page }));
  }

  private go(to: (file: Status) => Ask | undefined) {
    this.act(() =>
      this.redraw(async () => {
        const file = this.shownFile();
        const ask = file && to(file);

        if (!ask) return;

        const { error, page } = await this.server.ask(ask);

        if (error) return error;
        if (page) await this.rendered(page);
      })
    );
  }

  save() {
    this.act(() => {
      void this.flush();
      void this.queue(async () => {
        const { error } = await this.server.ask({ do: 'save' });
        this.message = error ?? this.refusal() ?? '';
      });
    });
  }

  private grab(event: PointerEvent) {
    const bar = event.currentTarget as HTMLElement;

    if ((event.target as Element).closest('button, [data-track]')) return;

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
    const {
      active,
      adding,
      at,
      compared,
      denied,
      hasProse,
      files,
      message,
      is: self
    } = this;
    const isDirty = files.some((x) => x.at != x.saved);

    if (denied || (!hasProse && !active && !isDirty)) return null;

    return (
      <div data-mdx-editor>
        <Popover />
        {active && !compared ? <Plus /> : null}
        {adding ? <Menu /> : null}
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
          {active && compared ? <Changes /> : null}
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
